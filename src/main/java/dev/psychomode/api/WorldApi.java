package dev.psychomode.api;

import dev.psychomode.act.Items;
import dev.psychomode.act.Names;
import dev.psychomode.act.Server;
import dev.psychomode.act.Sight;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import it.unimi.dsi.fastutil.objects.Reference2IntOpenHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.SectionPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.FluidTags;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.OwnableEntity;
import net.minecraft.world.entity.animal.sheep.Sheep;
import net.minecraft.world.entity.decoration.ItemFrame;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.monster.Creeper;
import net.minecraft.world.entity.monster.Enemy;
import net.minecraft.world.entity.npc.villager.Villager;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.vehicle.VehicleEntity;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.level.block.entity.SignBlockEntity;
import net.minecraft.world.level.block.entity.SignTextSlot;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.LevelChunkSection;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.function.Consumer;
import java.util.function.Predicate;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code world}. */
final class WorldApi {
	private WorldApi() {}

	/** The most blocks copied at once by {@code region}. */
	private static final int REGION = 4_000_000;
	/** The most candidates kept when only visible ones count. */
	private static final int CANDIDATES = 4096;

	static void register() {
		now("world.block", a -> Blocks.id(player().level().getBlockState(a.block(0))));
		now("world.state", a -> Blocks.text(player().level().getBlockState(a.block(0))));
		now("world.loaded", a -> player().level().hasChunkAt(a.block(0)));
		now("world.is", a -> Blocks.matching(a.name(1)).test(player().level().getBlockState(a.block(0))));
		now("world.light", a -> {
			var level = player().level();
			BlockPos b = a.block(0);
			return map("block", level.getBrightness(LightLayer.BLOCK, b), "sky", level.getBrightness(LightLayer.SKY, b));
		});
		now("world.biome", a -> Blocks.shorten(player().level().getBiome(a.block(0)).getRegisteredName()));
		now("world.time", a -> {
			var level = player().level();
			long t = level.getOverworldClockTime();
			return map("time", t % 24000, "day", t / 24000, "dark", t % 24000 >= 13000 && t % 24000 < 23000, "raining", level.isRaining(), "thundering", level.isThundering());
		});
		now("world.info", a -> {
			Minecraft mc = Minecraft.getInstance();
			var level = player().level();
			var server = mc.isLocalServer() ? null : mc.getCurrentServer();
			return map("server", server == null ? null : server.ip, "difficulty", level.getDifficulty().getSerializedName(), "minY", level.getMinY(), "maxY", level.getMaxY());
		});
		now("world.height", a -> player().level().getHeight(Heightmap.Types.MOTION_BLOCKING, (int) Math.floor(a.num(0)), (int) Math.floor(a.num(1))));
		now("world.ray", a -> {
			LocalPlayer p = player();
			BlockHitResult hit = p.level().clip(new ClipContext(a.point(0), a.point(1), ClipContext.Block.OUTLINE, a.options(2, "fluids").flag("fluids", false) ? ClipContext.Fluid.ANY : ClipContext.Fluid.NONE, p));
			if (hit.getType() == HitResult.Type.MISS) return null;
			Map<String, Object> out = Blocks.put(Args.at(hit.getBlockPos()), p.level().getBlockState(hit.getBlockPos()));
			out.put("face", hit.getDirection().getName());
			out.put("point", PlayerApi.pos(hit.getLocation()));
			return out;
		});
		now("world.sign", a -> {
			if (!(player().level().getBlockEntity(a.block(0)) instanceof SignBlockEntity s)) return null;
			return map("front", lines(s, SignTextSlot.FRONT), "back", lines(s, SignTextSlot.BACK));
		});
		now("world.players", a -> {
			List<Object> out = new ArrayList<>();
			for (PlayerInfo i : player().connection.getOnlinePlayers()) out.add(i.getProfile().name());
			return out;
		});
		now("world.sees", a -> {
			LocalPlayer p = player();
			Integer id = a.entity(0);
			if (id == null) return visible(p, a.block(0));
			Entity e = p.level().getEntity(id);
			return e != null && Sight.clear(p, e);
		});
		now("world.entity", a -> {
			LocalPlayer p = player();
			Entity e = p.level().getEntity(a.someEntity(0));
			return e == null || !e.isAlive() ? null : entity(p, e);
		});
		now("world.entities", a -> entities(player(), a.options(0, "type", "range", "hostile", "visible", "limit")));
		now("world.__region", a -> region((ClientLevel) player().level(), corner(a, false), corner(a, true)));
		later("world.find", WorldApi::find);
		later("world.settled", WorldApi::settled);
		later("world.survey", SurveyApi::survey);
	}

	/** A script that waits until the server has answered. */
	private static final class Waiting {
		final Server.Moment since = Server.moment();
		int left;
		Consumer<Object> finish;
	}

	private static final List<Waiting> WAITING = new ArrayList<>();

	private static Object settled(Args a) {
		Waiting w = new Waiting();
		w.left = (int) a.num(0, 200);
		if (Server.answered(w.since)) return true;
		if (w.left <= 0) return false;
		w.finish = Api.finish(a, x -> x, () -> WAITING.remove(w));
		WAITING.add(w);
		return Engine.PENDING;
	}

	static void tick() {
		for (Waiting w : List.copyOf(WAITING)) {
			boolean answered = Server.answered(w.since);
			if (!answered && --w.left > 0) continue;
			WAITING.remove(w);
			w.finish.accept(answered);
		}
	}

	private static List<String> lines(SignBlockEntity s, SignTextSlot side) {
		return s.getText(side).getMessages(false).stream().map(net.minecraft.network.chat.Component::getString).toList();
	}

	/** The lowest or highest corner of a box given as six numbers. */
	private static BlockPos corner(Args a, boolean max) {
		int[] c = new int[3];
		for (int i = 0; i < 3; i++) {
			int u = (int) Math.floor(a.num(i)), v = (int) Math.floor(a.num(i + 3));
			c[i] = max ? Math.max(u, v) : Math.min(u, v);
		}
		return new BlockPos(c[0], c[1], c[2]);
	}

	private static Object region(ClientLevel level, BlockPos min, BlockPos max) {
		int sx = max.getX() - min.getX() + 1, sy = max.getY() - min.getY() + 1, sz = max.getZ() - min.getZ() + 1;
		if ((long) sx * sy * sz > REGION) throw new ScriptError("RangeError", "region: at most " + REGION + " blocks at once");
		int[] data = new int[sx * sy * sz];
		List<String> palette = new ArrayList<>();
		Reference2IntOpenHashMap<BlockState> index = new Reference2IntOpenHashMap<>();
		index.defaultReturnValue(-1);
		BlockState unloaded = net.minecraft.world.level.block.Blocks.VOID_AIR.defaultBlockState();
		BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
		for (int z = 0; z < sz; z++) {
			for (int x = 0; x < sx; x++) {
				int wx = min.getX() + x, wz = min.getZ() + z;
				LevelChunk chunk = level.getChunkSource().getChunk(wx >> 4, wz >> 4, ChunkStatus.FULL, false);
				for (int y = 0; y < sy; y++) {
					BlockState s = chunk == null ? unloaded : chunk.getBlockState(at.set(wx, min.getY() + y, wz));
					int i = index.getInt(s);
					if (i < 0) {
						index.put(s, i = palette.size());
						palette.add(Blocks.text(s));
					}
					data[(y * sz + z) * sx + x] = i;
				}
			}
		}
		return map("min", Args.at(min), "size", map("x", sx, "y", sy, "z", sz), "palette", palette, "data", data);
	}

	// ---------- finding blocks ----------

	private record Found(BlockPos pos, BlockState state, double far) {}

	private static Object find(Args a) {
		LocalPlayer p = player();
		Predicate<BlockState> what = Blocks.matching(a.name(0));
		Args.Options o = a.options(1, "range", "limit", "visible", "near", "minY", "maxY", "open");
		int range = (int) Math.min(o.num("range", 48), 256);
		int limit = (int) Math.clamp(o.num("limit", 16), 1, CANDIDATES);
		boolean mustSee = o.flag("visible", false), open = o.flag("open", false);
		BlockPos near = o.block("near") == null ? p.blockPosition() : o.block("near");
		int minY = (int) o.num("minY", -4096), maxY = (int) o.num("maxY", 4096);
		ClientLevel level = (ClientLevel) p.level();
		return Api.work(a, () -> scan(level, near, range, minY, maxY, what, open, mustSee ? CANDIDATES : limit), found -> {
			List<Object> out = new ArrayList<>();
			LocalPlayer now = player();
			for (Object each : (List<?>) found) {
				Found f = (Found) each;
				if ((mustSee || Blocks.ore(f.state)) && !visible(now, f.pos)) continue;
				Map<String, Object> m = Blocks.put(Args.at(f.pos), f.state);
				m.put("distance", Math.sqrt(f.far));
				if (open) {
					m.put("sky", sky(level, f.pos));
					m.put("dry", free(level, f.pos, true));
				}
				out.add(m);
				if (out.size() >= limit) break;
			}
			return out;
		});
	}

	/** The nearest matches, nearest first. A section whose palette has none is skipped whole. */
	private static List<Found> scan(ClientLevel level, BlockPos near, int range, int minY, int maxY, Predicate<BlockState> what, boolean open, int limit) {
		PriorityQueue<Found> best = new PriorityQueue<>(Comparator.comparingDouble((Found f) -> f.far).reversed());
		Reference2IntOpenHashMap<BlockState> known = new Reference2IntOpenHashMap<>();
		Predicate<BlockState> test = s -> {
			int k = known.getInt(s);
			if (k == 0) known.put(s, k = what.test(s) ? 1 : 2);
			return k == 1;
		};
		int cx = near.getX() >> 4, cz = near.getZ() >> 4, r = (range >> 4) + 1;
		List<int[]> chunks = new ArrayList<>();
		for (int x = -r; x <= r; x++) for (int z = -r; z <= r; z++) chunks.add(new int[] {cx + x, cz + z, x * x + z * z});
		chunks.sort(Comparator.comparingInt(c -> c[2]));
		int lowest = Math.max(near.getY() - range, minY), highest = Math.min(near.getY() + range, maxY);
		// Hidden ores are left out afterwards, so once there is one, more candidates are kept.
		int keep = limit;
		for (int[] c : chunks) {
			double gap = Math.max(0, Math.sqrt(c[2]) - 1.5) * 16;
			if (best.size() >= keep && gap * gap > best.peek().far) break;
			LevelChunk chunk = level.getChunkSource().getChunk(c[0], c[1], ChunkStatus.FULL, false);
			if (chunk == null) continue;
			LevelChunkSection[] sections = chunk.getSections();
			for (int i = 0; i < sections.length; i++) {
				int base = SectionPos.sectionToBlockCoord(chunk.getSectionYFromSectionIndex(i));
				if (base + 15 < lowest || base > highest || !sections[i].maybeHas(test)) continue;
				for (int y = Math.max(0, lowest - base); y < 16 && base + y <= highest; y++) {
					for (int z = 0; z < 16; z++) {
						for (int x = 0; x < 16; x++) {
							BlockState s = sections[i].getBlockState(x, y, z);
							if (!test.test(s)) continue;
							if (keep < CANDIDATES && Blocks.ore(s)) keep = CANDIDATES;
							BlockPos at = new BlockPos((c[0] << 4) + x, base + y, (c[1] << 4) + z);
							double far = at.distSqr(near);
							if (far > (double) range * range || best.size() >= keep && far >= best.peek().far) continue;
							if (open && !free(level, at, false)) continue;
							best.add(new Found(at, s, far));
							if (best.size() > keep) best.poll();
						}
					}
				}
			}
		}
		List<Found> out = new ArrayList<>(best);
		out.sort(Comparator.comparingDouble(Found::far));
		return out;
	}

	/** Whether a side of a block is free, so that somebody may get at it without digging; when {@code dry}, out of water too. */
	private static boolean free(ClientLevel level, BlockPos at, boolean dry) {
		for (Direction d : Direction.values()) {
			BlockPos side = at.relative(d);
			LevelChunk chunk = level.getChunkSource().getChunk(side.getX() >> 4, side.getZ() >> 4, ChunkStatus.FULL, false);
			if (chunk == null) continue;
			BlockState s = chunk.getBlockState(side);
			if (!s.isSolidRender() && !s.getFluidState().is(FluidTags.LAVA) && !(dry && s.getFluidState().is(FluidTags.WATER))) return true;
		}
		return false;
	}

	/** The most light of the sky on a side of a block. */
	private static int sky(ClientLevel level, BlockPos at) {
		int most = 0;
		for (Direction d : Direction.values()) most = Math.max(most, level.getBrightness(LightLayer.SKY, at.relative(d)));
		return most;
	}

	private static final double[][] SPOTS = {{0.5, 0.5, 0.02}, {0.5, 0.5, 0.98}, {0.5, 0.02, 0.5}, {0.5, 0.98, 0.5}, {0.02, 0.5, 0.5}, {0.98, 0.5, 0.5}};

	/** Whether some side of a block is in plain sight from the player's eyes. */
	private static boolean visible(LocalPlayer p, BlockPos pos) {
		Vec3 eye = p.getEyePosition();
		for (double[] s : SPOTS) {
			Vec3 at = new Vec3(pos.getX() + s[0], pos.getY() + s[1], pos.getZ() + s[2]);
			BlockHitResult hit = p.level().clip(new ClipContext(eye, at, ClipContext.Block.VISUAL, ClipContext.Fluid.NONE, p));
			if (hit.getType() == HitResult.Type.MISS || hit.getBlockPos().equals(pos)) return true;
		}
		return false;
	}

	// ---------- entities ----------

	private static Object entities(LocalPlayer p, Args.Options o) {
		double range = o.num("range", 32);
		int limit = (int) o.num("limit", 64);
		List<Predicate<String>> types = switch (o.get("type")) {
			case null -> List.of(s -> true);
			case List<?> many -> many.stream().map(t -> kind(t.toString())).toList();
			case Object one -> List.of(kind(one.toString()));
		};
		boolean hostile = o.flag("hostile", false), mustSee = o.flag("visible", false);
		List<Entity> found = new ArrayList<>();
		for (Entity e : ((ClientLevel) p.level()).entitiesForRendering()) {
			if (e == p || e.distanceToSqr(p) > range * range || !e.isAlive() || hostile && !(e instanceof Enemy)) continue;
			String type = type(e);
			if (types.stream().anyMatch(t -> t.test(type))) found.add(e);
		}
		found.sort(Comparator.comparingDouble(e -> e.distanceToSqr(p)));
		List<Object> out = new ArrayList<>();
		for (Entity e : found) {
			if (out.size() >= limit) break;
			if (!mustSee || Sight.clear(p, e)) out.add(entity(p, e));
		}
		return out;
	}

	/** A type of entity, or a pattern; a name that none has is an error. */
	private static Predicate<String> kind(String name) {
		Identifier id = Identifier.tryParse(name);
		if (!name.contains("*") && (id == null || !BuiltInRegistries.ENTITY_TYPE.containsKey(id))) {
			throw new ScriptError("TypeError", "\"" + name + "\" is no entity" + Names.hint(name, BuiltInRegistries.ENTITY_TYPE.keySet().stream().map(Items::shorten)));
		}
		return Items.pattern(name);
	}

	private static String type(Entity e) {
		return Items.shorten(BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()));
	}

	static Map<String, Object> entity(LocalPlayer p, Entity e) {
		Map<String, Object> out = map("id", e.getId(), "uuid", e.getStringUUID(), "type", type(e), "x", e.getX(), "y", e.getY(), "z", e.getZ(),
			"height", e.getBbHeight(), "distance", e.distanceTo(p), "hostile", e instanceof Enemy, "motion", PlayerApi.pos(e.getDeltaMovement()));
		if (e.hasCustomName() || e instanceof Player) out.put("name", e.getName().getString());
		if (e instanceof LivingEntity l) {
			out.put("health", l.getHealth());
			out.put("baby", l.isBaby());
			if (!l.getMainHandItem().isEmpty()) out.put("held", ItemsApi.item(l.getMainHandItem()));
		}
		if (e instanceof OwnableEntity owned) out.put("tame", owned.getOwnerReference() != null);
		if (e instanceof ItemEntity i) out.put("item", ItemsApi.item(i.getItem()));
		if (e instanceof ItemFrame f) out.put("item", ItemsApi.item(f.getItem()));
		if (e instanceof Sheep s) {
			out.put("color", s.getColor().getName());
			out.put("sheared", s.isSheared());
		}
		if (e instanceof VehicleEntity || e.isVehicle()) out.put("yaw", (double) net.minecraft.util.Mth.wrapDegrees(e.getYRot()));
		if (e.isVehicle()) out.put("riders", e.getPassengers().stream().map(Entity::getId).toList());
		if (e instanceof Creeper c) out.put("fuse", c.getSwellDir() > 0);
		if (e instanceof Villager v) {
			out.put("profession", Blocks.shorten(v.getVillagerData().profession().getRegisteredName()));
			out.put("level", v.getVillagerData().level());
		}
		return out;
	}
}
