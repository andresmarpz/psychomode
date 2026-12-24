package dev.psychomode.api;

import dev.psychomode.engine.ScriptError;
import it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.TagKey;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.npc.villager.Villager;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.tags.FluidTags;

import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code world.survey}: gives {@link Survey} the world, and scripts what it found. */
final class SurveyApi {
	private SurveyApi() {}

	/** The most columns at once: more than a client ever has loaded. */
	private static final long COLUMNS = 1_000_000;

	static Object survey(Args a) {
		ClientLevel level = (ClientLevel) player().level();
		Integer y0 = height(a, 0), y1 = height(a, 1);
		if (y0 == null != (y1 == null)) throw new ScriptError("TypeError", a.function() + ": give both corners a y, or none");
		int ax = part(a, 0, "x"), az = part(a, 0, "z"), bx = part(a, 1, "x"), bz = part(a, 1, "z");
		int minY = y0 == null ? level.getMinY() : Math.max(level.getMinY(), Math.min(y0, y1)), maxY = y0 == null ? level.getMaxY() : Math.min(level.getMaxY(), Math.max(y0, y1));
		if (minY > maxY) throw new ScriptError("RangeError", a.function() + ": the world goes from y " + level.getMinY() + " to " + level.getMaxY());
		Survey.Box area = new Survey.Box(Math.min(ax, bx), minY, Math.min(az, bz), Math.max(ax, bx), maxY, Math.max(az, bz));
		if ((area.maxX() - (long) area.minX() + 1) * (area.maxZ() - (long) area.minZ() + 1) > COLUMNS) throw new ScriptError("RangeError", a.function() + ": at most " + COLUMNS + " columns at once");
		boolean columns = a.options(2, "columns").flag("columns", false);
		return Api.work(a, () -> {
			Survey s = new Survey(new Loaded(level), area);
			return new Done(s, SurveyMap.draw(s));
		}, done -> told((Done) done, area, columns));
	}

	private record Done(Survey survey, String map) {}

	private static Integer height(Args a, int i) {
		Object y = a.get(i) instanceof Map<?, ?> m ? m.get("y") : a.get(i) instanceof List<?> l && l.size() == 3 ? l.get(1) : null;
		return y instanceof Number n ? (Integer) (int) Math.floor(n.doubleValue()) : null;
	}

	private static int part(Args a, int i, String name) {
		Object v = a.get(i) instanceof Map<?, ?> m ? m.get(name) : a.get(i) instanceof List<?> l && l.size() == 3 ? l.get(name.equals("x") ? 0 : 2) : null;
		if (v instanceof Number n && Double.isFinite(n.doubleValue())) return (int) Math.floor(n.doubleValue());
		throw a.bad(i, "a corner such as { x: 1, z: 1 } or { x: 1, y: 64, z: 1 }");
	}

	/** Chunks as they were when first asked for. For one thread. */
	private static final class Loaded implements Survey.Land {
		private final ClientLevel level;
		private final String dimension;
		private final Long2ObjectOpenHashMap<LevelChunk> chunks = new Long2ObjectOpenHashMap<>();
		private final Map<BlockState, Survey.Kind> kinds = new IdentityHashMap<>();
		private final BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();

		Loaded(ClientLevel level) {
			this.level = level;
			dimension = Blocks.shorten(level.dimension().identifier().toString());
		}

		private LevelChunk chunk(int x, int z) {
			long key = ChunkPos.pack(x >> 4, z >> 4);
			if (!chunks.containsKey(key)) chunks.put(key, level.getChunkSource().getChunk(x >> 4, z >> 4, ChunkStatus.FULL, false));
			return chunks.get(key);
		}

		@Override
		public boolean loaded(int x, int z) {
			return chunk(x, z) != null;
		}

		@Override
		public int top(int x, int z) {
			return chunk(x, z).getHeight(Heightmap.Types.WORLD_SURFACE, x & 15, z & 15) + 1;
		}

		@Override
		public Survey.Kind at(int x, int y, int z) {
			return kinds.computeIfAbsent(chunk(x, z).getBlockState(at.set(x, y, z)), s -> kind(s, dimension));
		}
	}

	private static Survey.Kind kind(BlockState s, String dimension) {
		String id = Blocks.id(s);
		int is = s.isAir() ? 0 : Nature.of(id, dimension);
		// Blocks of mods are in no list, but in the tags if their mod cares for others.
		if (id.contains(":")) {
			if (tagged(s, "leaves", "overworld_natural_logs", "flowers", "saplings", "corals")) is = Nature.PLANT;
			else if (tagged(s, "dirt", "grass_blocks", "sand", "base_stone_overworld", "base_stone_nether", "nylium", "ores") || tagged(s, "c:ores", "c:stones")) is = Nature.GROUND;
		}
		FluidState fluid = s.getFluidState();
		if (fluid.is(FluidTags.WATER)) is |= Nature.WATER;
		if (fluid.is(FluidTags.LAVA)) is |= Nature.LAVA;
		return new Survey.Kind(id, is);
	}

	private static boolean tagged(BlockState s, String... tags) {
		return Stream.of(tags).anyMatch(t -> s.is(TagKey.<Block>create(Registries.BLOCK, Identifier.parse(t))));
	}

	private static Object told(Done done, Survey.Box area, boolean columns) {
		Survey s = done.survey;
		Map<String, Object> out = map("from", Args.at(new BlockPos(area.minX(), area.minY(), area.minZ())), "to", Args.at(new BlockPos(area.maxX(), area.maxY(), area.maxZ())));
		out.put("map", done.map);
		out.put("unloaded", s.unloaded().stream().map(b -> map("from", map("x", b.minX(), "z", b.minZ()), "to", map("x", b.maxX(), "z", b.maxZ()))).toList());
		out.put("built", s.things.stream().map(SurveyApi::thing).toList());
		out.put("villagers", villagers(area));
		out.put("placements", placements(area));
		if (columns) out.put("columns", map("width", s.width, "kinds", new String(s.kinds), "ground", s.ground, "water", s.water, "bed", s.bed, "built", s.built));
		return out;
	}

	private static Map<String, Object> thing(Survey.Thing t) {
		Survey.Box b = t.box();
		Map<String, Object> out = map("from", map("x", b.minX(), "y", b.minY(), "z", b.minZ()), "size", map("x", b.maxX() - b.minX() + 1, "y", b.maxY() - b.minY() + 1, "z", b.maxZ() - b.minZ() + 1),
			"blocks", t.blocks(), "main", t.main());
		if (!t.has().isEmpty()) out.put("has", t.has());
		if (t.cut()) out.put("cut", true);
		return out;
	}

	private static List<Object> villagers(Survey.Box area) {
		List<Object> out = new ArrayList<>();
		for (Entity e : ((ClientLevel) player().level()).entitiesForRendering()) {
			if (!(e instanceof Villager v) || !v.isAlive() || !inside(area, v.blockPosition())) continue;
			Map<String, Object> m = map("id", v.getId());
			m.putAll(Args.at(v.blockPosition()));
			m.put("profession", Blocks.shorten(v.getVillagerData().profession().getRegisteredName()));
			m.put("level", v.getVillagerData().level());
			if (v.isBaby()) m.put("baby", true);
			if (v.hasCustomName()) m.put("name", v.getName().getString());
			out.add(m);
		}
		return out;
	}

	private static boolean inside(Survey.Box a, BlockPos p) {
		return p.getX() >= a.minX() && p.getX() <= a.maxX() && p.getY() >= a.minY() && p.getY() <= a.maxY() && p.getZ() >= a.minZ() && p.getZ() <= a.maxZ();
	}

	/** Those that reach into the area, or null when Litematica can't be asked: the rest of the survey is still good. */
	private static List<Object> placements(Survey.Box area) {
		try {
			return SchematicApi.placements().stream().filter(p -> {
				Map<?, ?> m = (Map<?, ?>) p;
				BlockPos from = BlockPos.containing(Args.point(m.get("from"))), to = BlockPos.containing(Args.point(m.get("to")));
				return from.getX() <= area.maxX() && to.getX() >= area.minX() && from.getY() <= area.maxY() && to.getY() >= area.minY() && from.getZ() <= area.maxZ() && to.getZ() >= area.minZ();
			}).toList();
		} catch (ScriptError e) {
			return null;
		}
	}
}
