import dev.psychomode.nav.Planner;
import dev.psychomode.nav.Terrain;

import java.util.Arrays;

/** Long searches with the original Planner, timed when warm. The same worlds as pm_nav's bench_tests.blood. */
public final class PlannerBench {
	private record World(String name, int size, int height, Terrain.Cell[] cells, int[] from, int[] to, boolean dig, int blocks, int most) implements Terrain {
		@Override
		public Cell cell(int x, int y, int z) {
			return x < 0 || y < 0 || z < 0 || x >= size || z >= size || y >= height ? PlannerGolden.Grid.of('?') : cells[(y * size + z) * size + x];
		}
	}

	private static long hash(long x, long z) {
		return (x * 73856093L ^ z * 19349663L) & 0x7FFFFFFFL;
	}

	private static int ground(int x, int z) {
		return 1 + (int) (hash(x / 3, z / 3) % 2);
	}

	private static char at(String name, int size, int x, int y, int z) {
		switch (name) {
			case "maze", "sealed" -> {
				if (y == 0) return '#';
				boolean gap = (x / 8) % 2 == 0 ? z >= size - 3 : z < 3;
				return x % 8 == 4 && y <= 2 && !gap ? '|' : '.';
			}
			case "hills" -> {
				int top = ground(x, z);
				if (y == top - 1 && hash(x / 5 + 999, z / 5) % 11 == 0) return '~';
				return y < top || y < top + 3 && hash(x, z + 7) % 13 == 0 ? '#' : '.';
			}
			case "dig" -> {
				if (hash(x / 3 + y / 3 * 31, z / 3) % 97 == 0) return '!';
				return hash(x + y * 131L, z) % 41 == 0 ? 's' : '#';
			}
			default -> {
				return y == 0 ? '#' : '.';
			}
		}
	}

	private static World world(String name, int size, int height, int[] from, int[] to, boolean dig, int blocks, int most) {
		Terrain.Cell[] cells = new Terrain.Cell[size * size * height];
		Terrain.Cell[] kinds = new Terrain.Cell[128];
		for (int y = 0; y < height; y++) for (int z = 0; z < size; z++) for (int x = 0; x < size; x++) {
			char c = at(name, size, x, y, z);
			if (kinds[c] == null) kinds[c] = PlannerGolden.Grid.of(c);
			cells[(y * size + z) * size + x] = kinds[c];
		}
		if (name.equals("dig")) {
			cells[(from[1] * size + from[2]) * size + from[0]] = PlannerGolden.Grid.of('.');
			cells[((from[1] + 1) * size + from[2]) * size + from[0]] = PlannerGolden.Grid.of('.');
			cells[((from[1] - 1) * size + from[2]) * size + from[0]] = PlannerGolden.Grid.of('#');
		}
		return new World(name, size, height, cells, from, to, dig, blocks, most);
	}

	private static Planner.Goal goal(int[] to) {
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

	public static void main(String[] args) throws Exception {
		World[] worlds = {
			world("maze", 201, 6, new int[] {0, 1, 0}, new int[] {200, 1, 200}, false, 0, 250_000),
			world("sealed", 201, 6, new int[] {0, 1, 0}, new int[] {100, 4, 100}, false, 0, 250_000),
			world("hills", 160, 12, new int[] {0, ground(0, 0), 0}, new int[] {159, ground(159, 159), 159}, false, 0, 250_000),
			world("dig", 48, 24, new int[] {1, 18, 1}, new int[] {46, 4, 46}, true, 0, 150_000),
			world("build", 64, 40, new int[] {1, 1, 1}, new int[] {60, 30, 60}, false, 64, 150_000),
		};
		for (int warm = 0; warm < 30; warm++) for (World w : worlds) search(w);
		for (World w : worlds) {
			long[] times = new long[7];
			Planner planner = null;
			Planner.Path path = null;
			for (int i = 0; i < times.length; i++) {
				planner = new Planner(w, w.dig, w.blocks, w.most);
				long start = System.nanoTime();
				path = planner.find(w.from[0], w.from[1], w.from[2], goal(w.to));
				times[i] = System.nanoTime() - start;
			}
			Arrays.sort(times);
			System.out.printf("java %s median_ms %.2f min_ms %.2f nodes %d way %s %d%n", w.name, times[3] / 1e6, times[0] / 1e6, PlannerGolden.nodes(planner),
				path == null ? "none" : path.complete() ? "full" : "part", path == null ? 0 : path.steps().size());
		}
	}

	private static void search(World w) {
		new Planner(w, w.dig, w.blocks, w.most).find(w.from[0], w.from[1], w.from[2], goal(w.to));
	}
}
