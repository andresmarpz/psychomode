import dev.psychomode.nav.Planner;
import dev.psychomode.nav.Terrain;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import it.unimi.dsi.fastutil.longs.LongSet;
import net.minecraft.core.BlockPos;

import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;

/**
 * Runs the original Planner on seeded worlds and writes each world with what came of it, one case a line, to the file
 * named by the first argument. pm_nav's golden_tests.blood reads it. Besides the way it records how many nodes there
 * are and a hash of every question to the terrain, in order: the port has to look at the same cells in the same order.
 */
public final class PlannerGolden {
	static final class Grid implements Terrain {
		final int size, height;
		final char[] cells;
		long calls, hash;

		Grid(int size, int height, char[] cells) {
			this.size = size;
			this.height = height;
			this.cells = cells;
		}

		char at(int x, int y, int z) {
			return x < 0 || y < 0 || z < 0 || x >= size || z >= size || y >= height ? '?' : cells[(y * size + z) * size + x];
		}

		private void asked(int tag, int x, int y, int z) {
			calls++;
			hash = hash * 0x100000001b3L + (BlockPos.asLong(x, y, z) * 4 + tag);
		}

		@Override
		public Cell cell(int x, int y, int z) {
			asked(0, x, y, z);
			return of(at(x, y, z));
		}

		@Override
		public boolean edge(int x, int y, int z, int dx, int dz) {
			asked(1, x + dx, y, z + dz);
			char below = at(x, y - 1, z);
			return !(below == 'S' && dx > 0 || below == '_' && dz > 0);
		}

		@Override
		public boolean tender(int x, int y, int z) {
			asked(2, x, y, z);
			return at(x, y - 1, z) == 'F';
		}

		static Cell of(char c) {
			return switch (c) {
				case '.' -> new Cell(Kind.AIR, 0, -1, false);
				case '#', 'S' -> new Cell(Kind.SOLID, 1, 10, false);
				case 'B' -> new Cell(Kind.SOLID, 1, -1, false);
				case 's' -> new Cell(Kind.SOLID, 1, 5, true);
				case '~' -> new Cell(Kind.WATER, 0, -1, false);
				case '!' -> new Cell(Kind.LAVA, 0, -1, false);
				case '|' -> new Cell(Kind.WALL, 1.5f, -1, false);
				case 'H' -> new Cell(Kind.CLIMB, 0, -1, false);
				case 'D' -> new Cell(Kind.DOOR, 0, -1, false);
				case 'X' -> new Cell(Kind.DANGER, 0, -1, false);
				case 'o' -> new Cell(Kind.OPEN, 0, 1, false);
				case 'c' -> new Cell(Kind.OPEN, 0.0625f, 3, false);
				case '_' -> new Cell(Kind.SOLID, 0.5f, 12, false);
				case 'h' -> new Cell(Kind.SOLID, 0.6875f, 7, false);
				case 'F' -> new Cell(Kind.SOLID, 0.9375f, 9, false);
				default -> new Cell(Kind.UNKNOWN, 0, -1, false);
			};
		}
	}

	private static final String COMMON = "#.", ALL = "###...Bs~!|HDXoc_hFS?";

	private static final Map<String, Integer> seenMoves = new TreeMap<>();
	private static final Map<String, Integer> outcomes = new TreeMap<>();

	public static void main(String[] args) throws Exception {
		List<String> first = all();
		seenMoves.clear();
		outcomes.clear();
		// The second run is of warm code, so that no case is near the time the planner gives itself to look on.
		List<String> second = all();
		if (!first.equals(second)) throw new AssertionError("two runs of the original differ");
		write(Path.of(args[0]), second);
		System.out.println("cases " + second.size() + " outcomes " + outcomes + " moves " + seenMoves);
	}

	static void write(Path file, List<String> lines) throws IOException {
		Files.write(file, (String.join("\n", lines) + "\n").getBytes(StandardCharsets.US_ASCII));
	}

	private static List<String> all() throws Exception {
		List<String> out = new ArrayList<>();
		for (int i = 0; i < 260; i++) out.add(one(new Random(1000 + i), 5, 8));
		for (int i = 0; i < 160; i++) out.add(one(new Random(5000 + i), 9, 10));
		for (int i = 0; i < 40; i++) out.add(one(new Random(9000 + i), 16, 12));
		return out;
	}

	private static char pick(Random r, String from) {
		return from.charAt(r.nextInt(from.length()));
	}

	private static void put(char[] cells, int size, int height, int x, int y, int z, char c) {
		if (x >= 0 && y >= 0 && z >= 0 && x < size && z < size && y < height) cells[(y * size + z) * size + x] = c;
	}

	/** What random boxes seldom make: a wall with a door, a ditch, a pool, a ladder up a wall. */
	private static void features(Random r, int size, int height, char[] cells) {
		if (r.nextInt(5) == 0) {
			int x = r.nextInt(size), door = r.nextInt(size);
			char c = pick(r, "#B|");
			for (int z = 0; z < size; z++) for (int y = 1; y <= 3; y++) put(cells, size, height, x, y, z, z == door && y < 3 ? 'D' : c);
		}
		if (r.nextInt(5) == 0) {
			int x = r.nextInt(size);
			char c = pick(r, "..!~X");
			for (int z = 0; z < size; z++) put(cells, size, height, x, 0, z, c);
		}
		if (r.nextInt(6) == 0) {
			int x = r.nextInt(size), z = r.nextInt(size), w = 1 + r.nextInt(size), deep = 1 + r.nextInt(3);
			for (int i = x; i < x + w; i++) for (int k = z; k < z + w; k++) for (int y = 1; y <= deep; y++) put(cells, size, height, i, y, k, '~');
		}
		if (r.nextInt(5) == 0) {
			int x = r.nextInt(size - 1), z = r.nextInt(size), top = 2 + r.nextInt(height - 3);
			for (int y = 1; y <= top; y++) {
				put(cells, size, height, x, y, z, 'H');
				put(cells, size, height, x + 1, y, z, 'B');
			}
		}
	}

	private static String one(Random r, int size, int height) throws Exception {
		char[] cells = new char[size * size * height];
		java.util.Arrays.fill(cells, '.');
		java.util.Arrays.fill(cells, 0, size * size, pick(r, "####.!~F"));
		for (int b = r.nextInt(size * 2 + 1); b > 0; b--) {
			int x = r.nextInt(size), y = 1 + r.nextInt(height - 2), z = r.nextInt(size);
			int w = r.nextInt(5), h = r.nextInt(4), d = r.nextInt(5);
			char c = pick(r, r.nextBoolean() ? COMMON : ALL);
			for (int i = x; i <= Math.min(size - 1, x + w); i++)
				for (int j = y; j <= Math.min(height - 1, y + h); j++)
					for (int k = z; k <= Math.min(size - 1, z + d); k++) cells[(j * size + k) * size + i] = c;
		}
		features(r, size, height, cells);
		int[] from = {r.nextInt(size), 1 + r.nextInt(height - 2), r.nextInt(size)};
		int[] to = {r.nextInt(size), 1 + r.nextInt(height - 2), r.nextInt(size)};
		cells[(from[1] * size + from[2]) * size + from[0]] = '.';
		cells[((from[1] + 1) * size + from[2]) * size + from[0]] = '.';
		cells[((from[1] - 1) * size + from[2]) * size + from[0]] = pick(r, "######_hFS");
		// Mostly somewhere a body can be, or most goals would hang in the air.
		Grid look = new Grid(size, height, cells);
		for (int i = 0; i < 40 && r.nextInt(5) != 0 && !look.stand(to[0], to[1], to[2]); i++) to = new int[] {r.nextInt(size), 1 + r.nextInt(height - 2), r.nextInt(size)};
		boolean dig = r.nextBoolean();
		int blocks = r.nextBoolean() ? 0 : 1 + r.nextInt(8);
		int most = r.nextInt(8) == 0 ? 2 + r.nextInt(60) : 50_000;
		int deepest = new int[] {3, 3, 3, 5, 7}[r.nextInt(5)];
		LongSet avoid = new LongOpenHashSet();
		List<int[]> avoided = new ArrayList<>();
		if (r.nextInt(3) == 0) {
			for (int i = 1 + r.nextInt(20); i > 0; i--) {
				int[] at = {r.nextInt(size), r.nextInt(height), r.nextInt(size)};
				avoided.add(at);
				avoid.add(BlockPos.asLong(at[0], at[1], at[2]));
			}
		}
		// Kind 0: one cell. Kind 1: within reach of some of several blocks, and more of them is worth a longer way.
		int kind = r.nextInt(4) == 0 ? 1 : 0;
		double reach = r.nextBoolean() ? 1.5 : 2.5;
		List<int[]> targets = new ArrayList<>();
		targets.add(to);
		for (int i = kind == 1 ? r.nextInt(6) : 0; i > 0; i--) targets.add(new int[] {r.nextInt(size), 1 + r.nextInt(height - 2), r.nextInt(size)});

		Grid grid = new Grid(size, height, cells);
		Planner planner = new Planner(grid, dig, blocks, most).deepest(deepest).avoid(avoid);
		Planner.Path path = planner.find(from[0], from[1], from[2], goal(kind, reach, targets));

		StringBuilder out = new StringBuilder();
		out.append(size).append(' ').append(height).append(' ').append(dig ? 1 : 0).append(' ').append(blocks).append(' ').append(most)
			.append(' ').append(deepest).append(' ').append(kind).append(' ').append(reach == 1.5 ? 0 : 1);
		for (int v : from) out.append(' ').append(v);
		out.append(' ').append(avoided.size());
		for (int[] a : avoided) out.append(' ').append(a[0]).append(' ').append(a[1]).append(' ').append(a[2]);
		out.append(' ').append(targets.size());
		for (int[] a : targets) out.append(' ').append(a[0]).append(' ').append(a[1]).append(' ').append(a[2]);
		out.append(' ').append(cells);
		out.append(' ').append(nodes(planner)).append(' ').append(grid.calls).append(' ').append(Long.toUnsignedString(grid.hash));
		String outcome = path == null ? "none" : path.complete() ? "full" : "part";
		outcomes.merge(outcome, 1, Integer::sum);
		out.append(' ').append(outcome);
		if (path != null) {
			out.append(' ').append(path.steps().size());
			for (Planner.Step s : path.steps()) {
				seenMoves.merge(s.move().name(), 1, Integer::sum);
				out.append(' ').append(s.move().ordinal()).append(' ').append(s.x()).append(' ').append(s.y()).append(' ').append(s.z()).append(' ').append(s.dig().size());
				for (long[] d : s.dig()) out.append(' ').append(d[0]).append(' ').append(d[1]).append(' ').append(d[2]);
			}
		}
		return out.toString();
	}

	static int nodes(Planner planner) throws Exception {
		Field f = Planner.class.getDeclaredField("nodes");
		f.setAccessible(true);
		return ((it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap<?>) f.get(planner)).size();
	}

	private static Planner.Goal goal(int kind, double reach, List<int[]> targets) {
		int[] to = targets.getFirst();
		if (kind == 0) {
			return new Planner.Goal() {
				@Override
				public boolean reached(int x, int y, int z) {
					return x == to[0] && y == to[1] && z == to[2];
				}

				@Override
				public double distance(int x, int y, int z) {
					int dx = Math.abs(x - to[0]), dz = Math.abs(z - to[2]);
					return Math.max(dx, dz) + 0.42 * Math.min(dx, dz);
				}
			};
		}
		return new Planner.Goal() {
			private int count(int x, int y, int z) {
				int n = 0;
				for (int[] t : targets) {
					double dx = x - t[0], dy = y - t[1], dz = z - t[2];
					if (dx * dx + dy * dy + dz * dz <= reach * reach + 1e-6) n++;
				}
				return n;
			}

			@Override
			public boolean reached(int x, int y, int z) {
				return count(x, y, z) > 0;
			}

			@Override
			public double distance(int x, int y, int z) {
				double least = Double.MAX_VALUE;
				for (int[] t : targets) {
					int dx = Math.abs(x - t[0]), dz = Math.abs(z - t[2]);
					least = Math.min(least, Math.max(dx, dz) + 0.42 * Math.min(dx, dz) + Math.abs(y - t[1]));
				}
				return Math.max(0, least - reach * 1.42);
			}

			@Override
			public int worth(int x, int y, int z) {
				return count(x, y, z);
			}

			@Override
			public int most() {
				return Math.min(3, targets.size());
			}
		};
	}
}
