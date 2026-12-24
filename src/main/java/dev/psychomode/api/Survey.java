package dev.psychomode.api;

import it.unimi.dsi.fastutil.longs.Long2IntOpenHashMap;
import it.unimi.dsi.fastutil.longs.LongArrayList;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntPredicate;

/**
 * What an area looks like from above: the land, the water and what is built. It looks down each column until it meets the
 * ground and no further, so it never tells what lies under it. It knows nothing of the game.
 */
public final class Survey {
	/** Where there is no such height. */
	public static final int NONE = -9999;

	/** What a column is; the map has these too, but for {@code LAND} and {@code WATER}. */
	public static final char UNLOADED = '?', INSIDE = '%', EMPTY = '_', LAND = '.', WATER = '~', LAVA = '!', BUILT = '#', BUILT_IN_WATER = '=';

	/** A block: its id, and what it is as {@link Nature} has it. */
	public record Kind(String id, int is) {
		boolean has(int what) {
			return (is & what) != 0;
		}
	}

	/** The world as a survey sees it. */
	public interface Land {
		/** Whether the chunk of a column is there. Of one that is not, nothing else is asked. */
		boolean loaded(int x, int z);

		/** A height with nothing but air above it. */
		int top(int x, int z);

		Kind at(int x, int y, int z);
	}

	/** The corners, both inside. */
	public record Box(int minX, int minY, int minZ, int maxX, int maxY, int maxZ) {}

	/**
	 * Built blocks that touch each other, also at an edge or a corner. {@code main} are the most common ones, {@code has}
	 * what is worth telling of. It is {@code cut} when it may go on outside of the area or where nothing is loaded.
	 */
	public record Thing(Box box, int blocks, Map<String, Integer> main, Map<String, Integer> has, boolean cut) {}

	/** Columns in rows from west to east, the northern row first. */
	public final int minX, minZ, width, depth;
	/** Heights just above the ground, the water, what the water stands on, and what is built. */
	public final int[] ground, water, bed, built;
	public final char[] kinds;
	/** The largest first. */
	public final List<Thing> things;

	public Survey(Land land, Box area) {
		minX = area.minX;
		minZ = area.minZ;
		width = area.maxX - minX + 1;
		depth = area.maxZ - minZ + 1;
		int n = width * depth;
		ground = none(n);
		water = none(n);
		bed = none(n);
		built = none(n);
		kinds = new char[n];
		Cells cells = new Cells(area);
		for (int i = 0; i < n; i++) kinds[i] = column(land, area, i, cells);
		things = things(cells);
	}

	private static int[] none(int n) {
		int[] out = new int[n];
		Arrays.fill(out, NONE);
		return out;
	}

	private char column(Land land, Box area, int i, Cells cells) {
		int x = minX + i % width, z = minZ + i / width;
		if (!land.loaded(x, z)) return UNLOADED;
		int y = Math.min(land.top(x, z), area.maxY);
		if (y == area.maxY && land.at(x, y, z).has(Nature.GROUND) && land.at(x, y + 1, z).has(Nature.GROUND)) return INSIDE;
		// The top of the fluid that the last block was in, and whether that was one.
		int surface = NONE;
		boolean wet = false, lava = false;
		for (; y >= area.minY; y--) {
			Kind k = land.at(x, y, z);
			boolean ice = k.has(Nature.ICE), frozen = ice && frozen(land, area, x, y, z);
			if (k.has(Nature.WATER | Nature.LAVA) || frozen) {
				if (!wet) surface = y + 1;
				wet = true;
				// A slab with water in it is no lake by itself: it may be on a roof.
				if (water[i] == NONE && !k.has(Nature.BUILT)) {
					water[i] = surface;
					lava = k.has(Nature.LAVA);
				}
			} else {
				if (wet && water[i] == NONE && k.has(Nature.GROUND)) water[i] = surface;
				if (water[i] != NONE && bed[i] == NONE) bed[i] = y + 1;
				wet = false;
			}
			if (k.has(Nature.BUILT)) {
				if (built[i] == NONE) built[i] = y + 1;
				cells.add(x, y, z, k);
			}
			if (k.has(Nature.GROUND) || ice && !frozen) {
				ground[i] = y + 1;
				break;
			}
		}
		if (built[i] != NONE) return water[i] != NONE && !lava ? BUILT_IN_WATER : BUILT;
		return water[i] != NONE ? lava ? LAVA : WATER : ground[i] != NONE ? LAND : EMPTY;
	}

	/** Whether there is water below ice. */
	private static boolean frozen(Land land, Box area, int x, int y, int z) {
		while (--y >= area.minY) {
			Kind k = land.at(x, y, z);
			if (!k.has(Nature.ICE)) return k.has(Nature.WATER);
		}
		return false;
	}

	// ---------- what is built ----------

	/** The built blocks, each with its place in one number. */
	private static final class Cells {
		private static final int BITS = 20, ONE = 1 << BITS;
		final Box area;
		final LongArrayList keys = new LongArrayList();
		final List<Kind> kinds = new ArrayList<>();
		final Long2IntOpenHashMap index = new Long2IntOpenHashMap();

		Cells(Box area) {
			this.area = area;
			index.defaultReturnValue(-1);
		}

		/** One more than the distance from the corner, so that a neighbour is never below 0. */
		void add(int x, int y, int z, Kind k) {
			long key = ((long) (y - area.minY + 1) << BITS | z - area.minZ + 1) << BITS | x - area.minX + 1;
			index.put(key, kinds.size());
			keys.add(key);
			kinds.add(k);
		}

		int x(long key) {
			return (int) (key & ONE - 1) - 1 + area.minX;
		}

		int z(long key) {
			return (int) (key >> BITS & ONE - 1) - 1 + area.minZ;
		}

		int y(long key) {
			return (int) (key >> 2 * BITS) - 1 + area.minY;
		}
	}

	private List<Thing> things(Cells cells) {
		boolean[] seen = new boolean[cells.kinds.size()];
		List<Thing> out = new ArrayList<>();
		LongArrayList open = new LongArrayList();
		for (int first = 0; first < seen.length; first++) {
			if (seen[first]) continue;
			seen[first] = true;
			open.add(cells.keys.getLong(first));
			boolean field = cells.kinds.get(first).has(Nature.FIELD), cut = false;
			int blocks = 0, x0 = Integer.MAX_VALUE, y0 = x0, z0 = x0, x1 = Integer.MIN_VALUE, y1 = x1, z1 = x1;
			Map<String, Integer> all = new HashMap<>(), has = new HashMap<>();
			while (!open.isEmpty()) {
				long key = open.removeLong(open.size() - 1);
				Kind k = cells.kinds.get(cells.index.get(key));
				int x = cells.x(key), y = cells.y(key), z = cells.z(key);
				blocks++;
				all.merge(k.id, 1, Integer::sum);
				if (k.has(Nature.NOTABLE)) has.merge(k.id, 1, Integer::sum);
				x0 = Math.min(x0, x);
				y0 = Math.min(y0, y);
				z0 = Math.min(z0, z);
				x1 = Math.max(x1, x);
				y1 = Math.max(y1, y);
				z1 = Math.max(z1, z);
				cut = cut || edge(x, y, z, cells.area);
				for (int dy = -1; dy <= 1; dy++) for (int dz = -1; dz <= 1; dz++) for (int dx = -1; dx <= 1; dx++) {
					long next = key + (((long) dy << Cells.BITS) + dz << Cells.BITS) + dx;
					int i = cells.index.get(next);
					if (i < 0 || seen[i] || cells.kinds.get(i).has(Nature.FIELD) != field) continue;
					seen[i] = true;
					open.add(next);
				}
			}
			out.add(new Thing(new Box(x0, y0, z0, x1, y1, z1), blocks, most(all, 3), most(has, Integer.MAX_VALUE), cut));
		}
		out.sort(Comparator.comparingInt((Thing t) -> -t.blocks).thenComparingInt(t -> t.box.minZ).thenComparingInt(t -> t.box.minX));
		return out;
	}

	private boolean edge(int x, int y, int z, Box area) {
		if (x == area.minX || x == area.maxX || z == area.minZ || z == area.maxZ || y == area.minY || y == area.maxY) return true;
		int i = (z - minZ) * width + x - minX;
		for (int dz = -width; dz <= width; dz += width) for (int dx = -1; dx <= 1; dx++) if (kinds[i + dz + dx] == UNLOADED) return true;
		return false;
	}

	private static Map<String, Integer> most(Map<String, Integer> all, int limit) {
		Map<String, Integer> out = new LinkedHashMap<>();
		all.entrySet().stream().sorted(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey())).limit(limit).forEach(e -> out.put(e.getKey(), e.getValue()));
		return out;
	}

	// ---------- what is not loaded ----------

	/** Where nothing is loaded, as few boxes as go without much thought; their heights mean nothing. */
	public List<Box> unloaded() {
		return boxes(minX, minZ, width, depth, i -> kinds[i] == UNLOADED);
	}

	/** The columns for which it holds as such boxes; a column's number is row by row. */
	static List<Box> boxes(int minX, int minZ, int width, int depth, IntPredicate holds) {
		List<Box> out = new ArrayList<>();
		// Boxes that reach down to the row before, by where they begin and end.
		Map<Long, Box> open = new LinkedHashMap<>();
		for (int row = 0; row < depth; row++) {
			Map<Long, Box> now = new LinkedHashMap<>();
			for (int x = 0; x < width; x++) {
				int from = x;
				while (x < width && holds.test(row * width + x)) x++;
				if (x == from) continue;
				long key = (long) from << 32 | x;
				Box above = open.remove(key);
				now.put(key, new Box(minX + from, 0, above == null ? minZ + row : above.minZ, minX + x - 1, 0, minZ + row));
			}
			out.addAll(open.values());
			open = now;
		}
		out.addAll(open.values());
		return out;
	}
}
