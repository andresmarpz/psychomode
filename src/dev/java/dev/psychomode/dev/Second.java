package dev.psychomode.dev;

import dev.psychomode.act.Camera;
import dev.psychomode.engine.ScriptError;
import io.netty.channel.ChannelFuture;
import it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.RegistryAccess;
import net.minecraft.core.UUIDUtil;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.Connection;
import net.minecraft.network.DisconnectionDetails;
import net.minecraft.network.HashedStack;
import net.minecraft.network.PacketListener;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.ServerConnectionDetails;
import net.minecraft.network.chat.Component;
import net.minecraft.network.protocol.Packet;
import net.minecraft.network.protocol.PacketFlow;
import net.minecraft.network.protocol.common.*;
import net.minecraft.network.protocol.configuration.*;
import net.minecraft.network.protocol.game.*;
import net.minecraft.network.protocol.login.*;
import net.minecraft.server.level.ClientInformation;
import net.minecraft.server.network.EventLoopGroupHolder;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.PositionMoveRotation;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.function.Consumer;

/**
 * Another player on the test server, without a game of their own: only their line to the server, which this drives. It
 * walks straight ahead and does as it is told. For the server they are a player like any other.
 */
final class Second {
	private static final double PACE = 0.2;
	private static Second one;

	private final Connection line = new Connection(PacketFlow.CLIENTBOUND);
	private final RegistryAccess registries;
	private final CompletableFuture<Object> joined = new CompletableFuture<>();
	private int threshold;
	private String gone;
	private int id = -1;
	private Vec3 at;
	private float yaw, pitch, health = 20;
	private int age, sequence;
	private Vec3 goal;
	private CompletableFuture<Object> arrival;
	private BlockPos breaking;
	private int breakingFor;
	private CompletableFuture<Object> broken;
	private int menu;
	private int menuState;
	private String title;
	private List<ItemStack> items = List.of();

	private Second(RegistryAccess registries) {
		this.registries = registries;
	}

	// ---------- getting in ----------

	static CompletableFuture<Object> join(String name) {
		Minecraft mc = Minecraft.getInstance();
		leave();
		if (mc.getCurrentServer() == null) throw new ScriptError("the second player needs the test server");
		if (!(mc.getConnection().getConnection().getRemoteAddress() instanceof InetSocketAddress to) || !to.getAddress().isLoopbackAddress()) throw new ScriptError("only on a server of this computer");
		Second s = one = new Second(mc.getConnection().registryAccess());
		ChannelFuture open = Connection.connect(to, EventLoopGroupHolder.remote(false), s.line);
		open.addListener(f -> {
			if (!f.isSuccess()) {
				s.joined.completeExceptionally(f.cause());
				return;
			}
			s.line.initiateServerboundPlayConnection(ServerConnectionDetails.plain(to), s.listener(ClientLoginPacketListener.class, s::login));
			s.line.send(new ServerboundHelloPacket(name, UUIDUtil.createOfflinePlayerUUID(name)));
		});
		return s.joined;
	}

	static void leave() {
		if (one != null && one.line.isConnected()) one.line.disconnect(Component.literal("left"));
		one = null;
	}

	static Second get() {
		if (one == null || one.at == null) throw new ScriptError("there is no second player");
		if (one.gone != null) throw new ScriptError("the second player is gone: " + one.gone);
		return one;
	}

	/** One that hands every packet to a function; the interfaces have a method for each of over a hundred. */
	private <T extends PacketListener> T listener(Class<T> type, Consumer<Packet<?>> take) {
		InvocationHandler handler = (self, method, args) -> {
			if (method.isDefault()) return InvocationHandler.invokeDefault(self, method, args);
			switch (method.getName()) {
				case "isAcceptingMessages": return line.isConnected();
				case "flow": return PacketFlow.CLIENTBOUND;
				case "hashCode": return System.identityHashCode(self);
				case "equals": return self == args[0];
				case "toString": return "second player";
				case "onDisconnect":
					gone = ((DisconnectionDetails) args[0]).reason().getString();
					joined.completeExceptionally(new ScriptError("the server did not let the second player in: " + gone));
					// Or a script waits for them for ever.
					for (var waits : Arrays.asList(arrival, broken)) if (waits != null) waits.completeExceptionally(new ScriptError("the second player is gone: " + gone));
					return null;
				default:
					if (args != null && args.length == 1 && args[0] instanceof Packet<?> p) take.accept(p);
					return method.getReturnType() == boolean.class ? false : null;
			}
		};
		return type.cast(Proxy.newProxyInstance(Second.class.getClassLoader(), new Class<?>[] {type}, handler));
	}

	private void options(byte options, Packet<?> answer) {
		boolean packed = ConnectionOptionsPacket.isCompression(options);
		if (packed) line.setupInboundCompression(threshold, false);
		line.send(answer);
		if (packed) line.setupOutboundCompression(threshold);
	}

	private void login(Packet<?> packet) {
		switch (packet) {
			case ClientboundSetupCompressionPacket p -> threshold = p.compressionThreshold();
			case ClientboundApplyOptionsPacket p -> options(p.options(), ServerboundOptionsAppliedPacket.INSTANCE);
			case ClientboundLoginDisconnectPacket p -> line.disconnect(p.reason());
			case ClientboundLoginFinishedPacket p -> {
				line.setupInboundProtocol(ConfigurationProtocols.CLIENTBOUND, listener(ClientConfigurationPacketListener.class, this::configure));
				options(p.options(), ServerboundLoginAcknowledgedPacket.INSTANCE);
				line.setupOutboundProtocol(ConfigurationProtocols.SERVERBOUND);
				line.send(new ServerboundClientInformationPacket(ClientInformation.createDefault()));
			}
			default -> { }
		}
	}

	private void configure(Packet<?> packet) {
		if (common(packet)) return;
		switch (packet) {
			// It knows what the game beside it knows, which is on the same server.
			case ClientboundSelectKnownPacks p -> line.send(new ServerboundSelectKnownPacks(p.knownPacks()));
			case ClientboundCodeOfConductPacket _ -> line.send(ServerboundAcceptCodeOfConductPacket.INSTANCE);
			case ClientboundFinishConfigurationPacket _ -> {
				var buffers = RegistryFriendlyByteBuf.decorator(registries);
				line.setupInboundProtocol(GameProtocols.CLIENTBOUND_TEMPLATE.bind(buffers), listener(ClientGamePacketListener.class, p -> Minecraft.getInstance().execute(() -> play(p))));
				line.send(ServerboundFinishConfigurationPacket.INSTANCE);
				line.setupOutboundProtocol(GameProtocols.SERVERBOUND_TEMPLATE.bind(buffers, new GameProtocols.Context() {
					@Override
					public boolean hasInfiniteMaterials() {
						return false;
					}

					@Override
					public boolean canUseCommandBlocks() {
						return false;
					}
				}));
			}
			default -> { }
		}
	}

	private boolean common(Packet<?> packet) {
		switch (packet) {
			case ClientboundKeepAlivePacket p -> line.send(new ServerboundKeepAlivePacket(p.getId()));
			case ClientboundPingPacket p -> line.send(new ServerboundPongPacket(p.getId()));
			case ClientboundDisconnectPacket p -> line.disconnect(p.reason());
			default -> {
				return false;
			}
		}
		return true;
	}

	// ---------- playing ----------

	private void play(Packet<?> packet) {
		if (common(packet)) return;
		switch (packet) {
			case ClientboundBundlePacket p -> p.subPackets().forEach(this::play);
			case ClientboundLoginPacket p -> id = p.playerId();
			case ClientboundChunkBatchFinishedPacket _ -> line.send(new ServerboundChunkBatchReceivedPacket(20));
			case ClientboundPlayerPositionPacket p -> {
				boolean first = at == null;
				var before = new PositionMoveRotation(first ? Vec3.ZERO : at, Vec3.ZERO, yaw, pitch);
				var now = PositionMoveRotation.calculateAbsolute(before, p.change(), p.relatives());
				at = now.position();
				yaw = now.yRot();
				pitch = now.xRot();
				line.send(new ServerboundAcceptTeleportationPacket(p.id(), at.x, at.y, at.z, yaw, pitch));
				if (!first) return;
				line.send(new ServerboundPlayerLoadedPacket());
				joined.complete(null);
			}
			case ClientboundSetHealthPacket p -> {
				health = p.getHealth();
				if (health <= 0) line.send(new ServerboundClientCommandPacket(ServerboundClientCommandPacket.Action.PERFORM_RESPAWN));
			}
			case ClientboundOpenScreenPacket p -> {
				menu = p.getContainerId();
				title = p.getTitle().getString();
				items = List.of();
			}
			case ClientboundContainerClosePacket _ -> closed();
			case ClientboundContainerSetContentPacket p when p.containerId() == menu -> {
				menuState = p.stateId();
				items = new ArrayList<>(p.items());
			}
			case ClientboundContainerSetSlotPacket p when p.getContainerId() == menu -> {
				menuState = p.getStateId();
				if (p.getSlot() >= 0 && p.getSlot() < items.size()) items.set(p.getSlot(), p.getItem());
			}
			default -> { }
		}
	}

	private void closed() {
		menu = 0;
		title = null;
		items = List.of();
	}

	static void tick() {
		if (one != null) one.step();
	}

	private void step() {
		if (gone != null) return;
		if (line.isConnected()) line.tick();
		else if (!line.isConnecting()) line.handleDisconnection();
		if (at == null || gone != null) return;
		age++;
		boolean moves = goal != null;
		if (moves) {
			Vec3 way = goal.subtract(at);
			if (way.length() <= PACE) {
				at = goal;
				goal = null;
				arrival.complete(null);
			} else {
				at = at.add(way.normalize().scale(PACE));
			}
		}
		if (moves || age % 20 == 0) line.send(new ServerboundMovePlayerPacket.PosRot(at, yaw, pitch, true, false));
		if (breaking != null && --breakingFor <= 0) {
			line.send(new ServerboundPlayerActionPacket(ServerboundPlayerActionPacket.Action.STOP_DESTROY_BLOCK, breaking, Direction.UP, ++sequence));
			breaking = null;
			broken.complete(null);
		}
		line.send(ServerboundClientTickEndPacket.INSTANCE);
	}

	/** Walks in a straight line, through whatever is there; the server puts them back if that can't be. */
	CompletableFuture<Object> go(Vec3 to) {
		if (arrival != null) arrival.complete(null);
		look(to.add(0, 1.6, 0));
		goal = to;
		return arrival = new CompletableFuture<>();
	}

	private void look(Vec3 to) {
		float[] turn = Camera.angles(at.add(0, 1.62, 0), to);
		yaw = turn[0];
		pitch = turn[1];
		// Without the place: the server throws out whoever tells it twice in one tick.
		line.send(new ServerboundMovePlayerPacket.Rot(yaw, pitch, true, false));
	}

	void use(BlockPos pos) {
		Vec3 top = Vec3.atBottomCenterOf(pos).add(0, 1, 0);
		look(top);
		line.send(new ServerboundUseItemOnPacket(InteractionHand.MAIN_HAND, new BlockHitResult(top, Direction.UP, pos, false), ++sequence));
	}

	/** Moves a stack from the chest to themselves or back, as with the shift key. */
	void click(int slot) {
		if (menu == 0) throw new ScriptError("the second player has no menu open");
		line.send(new ServerboundContainerClickPacket(menu, menuState, (short) slot, (byte) 0, ContainerInput.QUICK_MOVE, new Int2ObjectOpenHashMap<>(), HashedStack.EMPTY));
	}

	void close() {
		if (menu != 0) line.send(new ServerboundContainerClosePacket(menu));
		closed();
	}

	CompletableFuture<Object> breaks(BlockPos pos, int ticks) {
		look(Vec3.atCenterOf(pos));
		line.send(new ServerboundPlayerActionPacket(ServerboundPlayerActionPacket.Action.START_DESTROY_BLOCK, pos, Direction.UP, ++sequence));
		breaking = pos;
		breakingFor = ticks;
		return broken = new CompletableFuture<>();
	}

	/** Hits the character of the game this runs in. */
	void hit() {
		var foe = Minecraft.getInstance().player;
		look(foe.getEyePosition());
		line.send(new ServerboundAttackPacket(foe.getId()));
	}

	Map<String, Object> state() {
		Map<String, Object> out = new HashMap<>(Map.of("id", id, "x", at.x, "y", at.y, "z", at.z, "health", (double) health));
		out.put("menu", title);
		List<Object> all = new ArrayList<>();
		for (int i = 0; i < items.size(); i++) {
			ItemStack s = items.get(i);
			if (!s.isEmpty()) all.add(Map.of("slot", i, "id", BuiltInRegistries.ITEM.getKey(s.getItem()).getPath(), "count", s.getCount()));
		}
		out.put("items", all);
		return out;
	}
}