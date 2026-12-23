package dev.psychomode.dev;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.brigadier.arguments.FloatArgumentType;
import com.mojang.brigadier.arguments.IntegerArgumentType;
import com.mojang.brigadier.arguments.StringArgumentType;
import dev.psychomode.act.Camera;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.input.MouseButtonInfo;
import java.util.HashMap;
import java.util.Map;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommands.argument;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommands.literal;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;
import net.minecraft.world.phys.Vec3;

/** Only for development: opens a world for tests by itself, as {@code -Dpsychomode.world=name} or {@code name:flat}. */
public final class DevWorld implements ClientModInitializer {
	private final Map<InputConstants.Key, Integer> holding = new HashMap<>();
	private boolean done;

	@Override
	public void onInitializeClient() {
		ClientCommandRegistrationCallback.EVENT.register((dispatcher, registries) -> dispatcher.register(literal("dev")
			.then(literal("click").then(argument("x", IntegerArgumentType.integer()).then(argument("y", IntegerArgumentType.integer()).executes(c -> {
				Screen s = Minecraft.getInstance().gui.screen();
				var e = new MouseButtonEvent(IntegerArgumentType.getInteger(c, "x"), IntegerArgumentType.getInteger(c, "y"), new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0));
				if (s != null && s.mouseClicked(e, false)) s.mouseReleased(e);
				return 1;
			}))))
			.then(literal("type").then(argument("text", StringArgumentType.greedyString()).executes(c -> {
				Screen s = Minecraft.getInstance().gui.screen();
				if (s != null) StringArgumentType.getString(c, "text").codePoints().forEach(k -> s.charTyped(new CharacterEvent(k)));
				return 1;
			})))
			.then(literal("quit").executes(c -> {
				Minecraft.getInstance().schedule(Minecraft.getInstance()::stop);
				return 1;
			}))
			.then(literal("speed").then(argument("times", FloatArgumentType.floatArg(0.1f, 50)).executes(c -> {
				Pace.set(FloatArgumentType.getFloat(c, "times"));
				return 1;
			})))
			// Holds the server of the test world up, as a busy computer does.
			.then(literal("stall").then(argument("ms", IntegerArgumentType.integer(0, 30000)).executes(c -> {
				int ms = IntegerArgumentType.getInteger(c, "ms");
				var server = Minecraft.getInstance().getSingleplayerServer();
				if (server == null) return 0;
				server.execute(() -> {
					try {
						Thread.sleep(ms);
					} catch (InterruptedException e) {
						Thread.currentThread().interrupt();
					}
				});
				return 1;
			})))
			.then(literal("save").then(argument("name", StringArgumentType.word()).executes(c -> {
				Checkpoints.save(StringArgumentType.getString(c, "name"));
				return 1;
			})))
			.then(literal("load").then(argument("name", StringArgumentType.word()).executes(c -> {
				Checkpoints.load(StringArgumentType.getString(c, "name"), System.getProperty("psychomode.world", "psychotest").split(":")[0]);
				return 1;
			})))
			.then(literal("join").then(argument("address", StringArgumentType.greedyString()).executes(c -> {
				String address = StringArgumentType.getString(c, "address");
				Minecraft mc = Minecraft.getInstance();
				mc.schedule(() -> {
					if (mc.level != null) mc.disconnectFromWorld(Component.literal("join"));
					ConnectScreen.startConnecting(new TitleScreen(), mc, ServerAddress.parseString(address), new ServerData("test", address, ServerData.Type.OTHER), false, null);
				});
				return 1;
			})))
			// As the player's right mouse button, for 0 ticks when it is down and up again before the next one.
			.then(literal("use").then(argument("ticks", IntegerArgumentType.integer(0)).executes(c -> {
				InputConstants.Key key = Minecraft.getInstance().options.keyUse.getDefaultKey();
				int ticks = IntegerArgumentType.getInteger(c, "ticks");
				KeyMapping.click(key);
				if (ticks > 0) {
					KeyMapping.set(key, true);
					holding.put(key, ticks);
				}
				return 1;
			})))
			// As a quick move of the player's mouse onto the middle of a block.
			.then(literal("look").then(argument("x", IntegerArgumentType.integer()).then(argument("y", IntegerArgumentType.integer()).then(argument("z", IntegerArgumentType.integer()).executes(c -> {
				var p = Minecraft.getInstance().player;
				var at = new Vec3(IntegerArgumentType.getInteger(c, "x") + 0.5, IntegerArgumentType.getInteger(c, "y") + 0.5, IntegerArgumentType.getInteger(c, "z") + 0.5);
				float[] turn = Camera.angles(p.getEyePosition(), at);
				p.setYRot(turn[0]);
				p.setXRot(turn[1]);
				return 1;
			})))))
			.then(literal("home").executes(c -> {
				Minecraft mc = Minecraft.getInstance();
				mc.schedule(() -> {
					if (mc.level != null) mc.disconnectFromWorld(Component.literal("home"));
					open(mc, System.getProperty("psychomode.world", "psychotest").split(":")[0], false);
				});
				return 1;
			}))
			.then(literal("esc").executes(c -> {
				Screen s = Minecraft.getInstance().gui.screen();
				if (s != null) s.onClose();
				return 1;
			}))
			.then(literal("key").then(argument("key", StringArgumentType.word()).then(argument("ticks", IntegerArgumentType.integer()).executes(c -> {
				InputConstants.Key key = InputConstants.getKey("key.keyboard." + StringArgumentType.getString(c, "key"));
				KeyMapping.click(key);
				KeyMapping.set(key, true);
				holding.put(key, IntegerArgumentType.getInteger(c, "ticks"));
				return 1;
			}))))));
		ClientTickEvents.END_CLIENT_TICK.register(mc -> holding.entrySet().removeIf(e -> {
			if (e.setValue(e.getValue() - 1) > 0) return false;
			KeyMapping.set(e.getKey(), false);
			return true;
		}));
		ClientTickEvents.END_CLIENT_TICK.register(Checkpoints::tick);
		Ticks.watch();
		ClientTickEvents.END_CLIENT_TICK.register(mc -> Second.tick());
		ClientTickEvents.END_CLIENT_TICK.register(mc -> Cost.tick());
		String wish = System.getProperty("psychomode.world");
		if (wish == null) return;
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			if (done || !(mc.gui.screen() instanceof TitleScreen) || mc.gui.overlay() != null) return;
			done = true;
			open(mc, wish.split(":")[0], wish.endsWith(":flat"));
		});
	}

	static void open(Minecraft mc, String name, boolean flat) {
		if (mc.getLevelSource().levelExists(name)) {
			mc.createWorldOpenFlows().openWorld(name, () -> mc.gui.setScreen(new TitleScreen()));
			return;
		}
		LevelSettings settings = new LevelSettings(name, GameType.SURVIVAL, new LevelSettings.DifficultySettings(Difficulty.NORMAL, false, false), true, WorldDataConfiguration.DEFAULT);
		mc.createWorldOpenFlows().createFreshLevel(name, settings, new WorldOptions(4242L, true, false),
			r -> r.lookupOrThrow(Registries.WORLD_PRESET).getOrThrow(flat ? WorldPresets.FLAT : WorldPresets.NORMAL).value().createWorldDimensions(), new TitleScreen());
	}
}