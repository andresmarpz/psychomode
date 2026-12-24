package dev.psychomode;

import dev.psychomode.api.Nature;
import dev.psychomode.api.Survey;
import dev.psychomode.api.Survey.Box;
import dev.psychomode.api.Survey.Kind;
import dev.psychomode.api.Survey.Thing;
import dev.psychomode.api.SurveyMap;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Surveys of an invented land. */
class SurveyTest {
	/** Chunks 16 wide, stone up to y 59, dirt and grass up to 63, and what the tests put there. */
	private static final class World implements Survey.Land {
		private final Map<String, String> blocks = new HashMap<>();
		private String dimension = "overworld";
		private int gone = Integer.MAX_VALUE;

		World set(int x, int y, int z, String id) {
			blocks.put(x + " " + y + " " + z, id);
			return this;
		}

		World fill(int x0, int y0, int z0, int x1, int y1, int z1, String id) {
			for (int x = x0; x <= x1; x++) for (int y = y0; y <= y1; y++) for (int z = z0; z <= z1; z++) set(x, y, z, id);
			return this;
		}

		@Override
		public boolean loaded(int x, int z) {
			return x < gone;
		}

		@Override
		public int top(int x, int z) {
			return 100;
		}

		/** "wet " before an id is a block with water in it. */
		@Override
		public Kind at(int x, int y, int z) {
			assertTrue(loaded(x, z), "asked for a block that is not loaded");
			String id = blocks.getOrDefault(x + " " + y + " " + z, y < 40 ? "air" : y < 60 ? "stone" : y < 63 ? "dirt" : y == 63 ? "grass_block" : "air");
			boolean wet = id.startsWith("wet ") || id.equals("kelp") || id.equals("seagrass");
			if (wet) id = id.replace("wet ", "");
			return new Kind(id, Nature.of(id, dimension) | (wet ? Nature.WATER : 0));
		}
	}

	private static final Box AREA = new Box(-8, 40, 0, 39, 120, 29);

	/**
	 * A cove in the west, a lake with a bridge in the middle, a house and a tree in the north east, a hill with a cave mouth in
	 * the south east.
	 */
	private static World land() {
		World w = new World();
		for (int x = -8; x <= -3; x++) w.fill(x, 66 + x, 4, x, 63, 12, "water");
		// The lake is deeper to the middle; the bed is of sand and gravel.
		for (int x = 4; x <= 15; x++) for (int z = 8; z <= 19; z++) {
			int deep = Math.min(5, Math.min(Math.min(x - 3, 16 - x), Math.min(z - 7, 20 - z)));
			w.fill(x, 64 - deep, z, x, 63, z, "water").set(x, 63 - deep, z, x % 2 == 0 ? "sand" : "gravel");
		}
		w.set(9, 59, 13, "seagrass").set(10, 59, 14, "kelp").set(10, 60, 14, "kelp").set(5, 64, 9, "lily_pad");
		w.fill(2, 65, 16, 17, 65, 17, "oak_planks").fill(2, 64, 16, 2, 64, 17, "oak_stairs").fill(17, 64, 16, 17, 64, 17, "oak_stairs");
		// In the lake: slabs at the surface, rails on the bed.
		w.fill(6, 63, 10, 8, 63, 10, "wet stone_slab").fill(11, 59, 12, 11, 59, 14, "wet rail");
		w.fill(24, 63, 3, 28, 63, 7, "cobblestone").fill(24, 64, 3, 28, 66, 7, "oak_planks").fill(25, 64, 4, 27, 66, 6, "air").fill(24, 67, 3, 28, 67, 7, "oak_slab");
		w.set(25, 64, 4, "chest").set(27, 64, 4, "crafting_table").set(28, 67, 7, "wet oak_slab");
		w.fill(33, 64, 5, 33, 68, 5, "oak_log").fill(31, 67, 3, 35, 69, 7, "oak_leaves").fill(33, 67, 5, 33, 68, 5, "oak_log").set(20, 64, 5, "poppy");
		w.fill(26, 64, 20, 36, 69, 27, "stone").fill(26, 70, 20, 36, 70, 27, "grass_block").fill(26, 64, 22, 32, 66, 24, "air");
		w.set(31, 64, 23, "chest").set(32, 50, 23, "diamond_block");
		return w;
	}

	private static int at(Survey s, int x, int z) {
		return (z - s.minZ) * s.width + x - s.minX;
	}

	private static String heights(Survey s, int x, int z) {
		int i = at(s, x, z);
		return s.kinds[i] + " " + s.ground[i] + " " + s.water[i] + " " + s.bed[i] + " " + s.built[i];
	}

	private static final int NONE = Survey.NONE;

	@Test
	void coveIsWaterAndHasItsDepth() {
		Survey s = new Survey(land(), AREA);
		assertEquals("~ 63 64 63 " + NONE, heights(s, -3, 8));
		assertEquals("~ 58 64 58 " + NONE, heights(s, -8, 8));
		assertEquals(". 64 " + NONE + " " + NONE + " " + NONE, heights(s, -2, 8));
	}

	@Test
	void lakeBedIsUnderPlantsToo() {
		Survey s = new Survey(land(), AREA);
		assertEquals("~ 63 64 63 " + NONE, heights(s, 4, 12));
		assertEquals("~ 59 64 59 " + NONE, heights(s, 9, 13));
		assertEquals("~ 59 64 59 " + NONE, heights(s, 10, 14));
		assertEquals("~ 62 64 62 " + NONE, heights(s, 5, 9));
	}

	@Test
	void whatStandsInWaterIsBuiltAndTheWaterIsStillThere() {
		Survey s = new Survey(land(), AREA);
		assertEquals("= 61 64 61 64", heights(s, 7, 10));
		assertEquals("= 59 64 59 60", heights(s, 11, 13));
		assertEquals("= 61 64 61 66", heights(s, 10, 17));
		assertEquals("# 64 " + NONE + " " + NONE + " 66", heights(s, 3, 17));
	}

	/** With only water in the block itself, on the ground and on a roof. */
	@Test
	void slabWithWaterIsNoLakeOnARoof() {
		Survey s = new Survey(land().set(20, 64, 20, "wet stone_slab"), AREA);
		assertEquals("# 63 " + NONE + " " + NONE + " 68", heights(s, 28, 7));
		assertEquals("= 64 65 64 65", heights(s, 20, 20));
	}

	@Test
	void treesAndFlowersAreNoGround() {
		Survey s = new Survey(land(), AREA);
		for (int[] p : new int[][] {{33, 5}, {31, 3}, {20, 5}}) assertEquals(". 64 " + NONE + " " + NONE + " " + NONE, heights(s, p[0], p[1]));
	}

	@Test
	void builtThingsAreBoxesWithWhatIsInThem() {
		List<Thing> things = new Survey(land(), AREA).things;
		Thing house = things.stream().filter(t -> t.has().containsKey("chest")).findFirst().orElseThrow();
		assertEquals(new Box(24, 63, 3, 28, 67, 7), house.box());
		assertEquals(Map.of("chest", 1, "crafting_table", 1), house.has());
		assertEquals(List.of("oak_planks", "cobblestone", "oak_slab"), List.copyOf(house.main().keySet()));
		assertEquals(25 + 48 + 25 + 2, house.blocks());
		assertFalse(house.cut());
		assertEquals(List.of(new Box(24, 63, 3, 28, 67, 7), new Box(2, 64, 16, 17, 65, 17), new Box(6, 63, 10, 8, 63, 10), new Box(11, 59, 12, 11, 59, 14)), things.stream().map(Thing::box).toList());
		assertEquals(Map.of("rail", 3), things.getLast().has());
	}

	/** The chest in the cave and the block in the rock are nobody's to know. */
	@Test
	void nothingUnderTheGroundIsTold() {
		Survey s = new Survey(land(), AREA);
		assertEquals(". 71 " + NONE + " " + NONE + " " + NONE, heights(s, 31, 23));
		assertTrue(s.things.stream().allMatch(t -> t.box().maxX() < 29));
	}

	@Test
	void boxThatBeginsInRockTellsNothingThere() {
		Survey s = new Survey(land(), new Box(26, 40, 20, 36, 65, 27));
		assertEquals("% " + NONE + " " + NONE + " " + NONE + " " + NONE, heights(s, 36, 23));
		assertEquals("% " + NONE + " " + NONE + " " + NONE + " " + NONE, heights(s, 26, 20));
		assertEquals(". 64 " + NONE + " " + NONE + " " + NONE, heights(s, 27, 23));
		assertEquals(". 64 " + NONE + " " + NONE + " " + NONE, heights(new Survey(land(), new Box(0, 40, 0, 1, 63, 1)), 0, 0));
	}

	@Test
	void whatIsNotLoadedIsNeverGround() {
		World w = land();
		w.gone = 27;
		Survey s = new Survey(w, AREA);
		assertEquals("? " + NONE + " " + NONE + " " + NONE + " " + NONE, heights(s, 27, 0));
		assertEquals(List.of(new Box(27, 0, 0, 39, 0, 29)), s.unloaded());
		Thing house = s.things.getFirst().has().isEmpty() ? s.things.get(1) : s.things.getFirst();
		assertTrue(house.cut());
		assertEquals(26, house.box().maxX());
	}

	@Test
	void unloadedPartsAreFewBoxes() {
		World w = new World();
		Survey.Land holes = new Survey.Land() {
			@Override
			public boolean loaded(int x, int z) {
				return !(z < 16 || x >= 16 && x < 32 && z < 32);
			}

			@Override
			public int top(int x, int z) {
				return w.top(x, z);
			}

			@Override
			public Kind at(int x, int y, int z) {
				return w.at(x, y, z);
			}
		};
		Survey s = new Survey(holes, new Box(0, 40, 0, 47, 120, 47));
		assertEquals(List.of(new Box(0, 0, 0, 47, 0, 15), new Box(16, 0, 16, 31, 0, 31)), s.unloaded());
	}

	@Test
	void iceIsWaterOnlyOverWater() {
		World w = new World().fill(0, 60, 0, 3, 62, 3, "water").fill(0, 63, 0, 3, 63, 3, "ice").set(6, 64, 0, "ice");
		Survey s = new Survey(w, new Box(0, 40, 0, 7, 120, 3));
		assertEquals("~ 60 64 60 " + NONE, heights(s, 1, 1));
		assertEquals(". 65 " + NONE + " " + NONE + " " + NONE, heights(s, 6, 0));
	}

	@Test
	void lavaIsNoWater() {
		Survey s = new Survey(new World().fill(0, 62, 0, 1, 63, 0, "lava").set(1, 64, 0, "cobblestone"), new Box(0, 40, 0, 2, 120, 0));
		assertEquals("! 62 64 62 " + NONE, heights(s, 0, 0));
		assertEquals("# 62 64 62 65", heights(s, 1, 0));
	}

	@Test
	void columnWithoutGroundIsEmpty() {
		Survey s = new Survey(new World().fill(0, 40, 0, 0, 63, 0, "air"), new Box(0, 40, 0, 1, 120, 0));
		assertEquals("_ " + NONE + " " + NONE + " " + NONE + " " + NONE, heights(s, 0, 0));
	}

	/** Fields are ground and built, and they do not tie houses together; nor do rails. */
	@Test
	void pathsJoinNoHouses() {
		World w = new World().set(1, 64, 1, "oak_planks").fill(2, 63, 1, 8, 63, 1, "dirt_path").set(8, 64, 1, "rail").set(9, 64, 1, "oak_planks").set(5, 63, 2, "farmland").set(5, 64, 2, "wheat");
		Survey s = new Survey(w, new Box(0, 40, 0, 10, 120, 3));
		assertEquals(List.of(10, 1, 1), s.things.stream().map(Thing::blocks).toList());
		assertEquals("# 64 " + NONE + " " + NONE + " 65", heights(s, 5, 2));
	}

	/** The lines of a map without those above it. */
	private static List<String> rows(String map) {
		List<String> all = map.lines().toList();
		return all.subList(all.stream().map(l -> l.strip().startsWith("|")).toList().indexOf(true) + 1, all.size());
	}

	private static char on(String map, Survey s, int x, int z) {
		String row = rows(map).get(z - s.minZ);
		return row.charAt(row.length() - s.width + x - s.minX);
	}

	@Test
	void mapShowsWaterHeightBuiltAndNotLoaded() {
		World w = land();
		w.gone = 38;
		Survey s = new Survey(w, AREA);
		String map = SurveyMap.draw(s);
		System.out.println(map + map.length() + " characters");
		assertEquals(30, rows(map).size());
		assertEquals("~--,", "" + on(map, s, -8, 8) + on(map, s, -5, 8) + on(map, s, -4, 8) + on(map, s, -3, 8));
		assertEquals("0#=7?", "" + on(map, s, 0, 0) + on(map, s, 24, 3) + on(map, s, 10, 16) + on(map, s, 31, 23) + on(map, s, 38, 0));
		assertTrue(map.contains("0 = y 64,"), map);
	}

	/** A mark above the map stands over the column that it names. */
	@Test
	void marksStandAboveTheirColumns() {
		Survey s = new Survey(new World().set(-10, 64, 1, "bricks").set(10, 64, 1, "bricks"), new Box(-13, 40, -1, 20, 120, 2));
		List<String> lines = SurveyMap.draw(s).lines().toList();
		String marks = lines.get(lines.size() - 5), row = lines.get(lines.size() - 2);
		assertTrue(row.startsWith(" 1 "), row);
		assertEquals(row.indexOf('#'), marks.indexOf("|-10"));
		assertEquals(row.lastIndexOf('#'), marks.indexOf("|10"));
	}

	@Test
	void largeAreaIsDrawnCoarselyAndHidesNothing() {
		World w = new World().set(151, 64, 101, "torch").fill(40, 62, 40, 40, 63, 40, "water");
		w.gone = 299;
		Survey s = new Survey(w, new Box(0, 60, 0, 299, 66, 299));
		String map = SurveyMap.draw(s);
		assertTrue(map.length() <= SurveyMap.ROOM, map.length() + "");
		assertTrue(map.contains("each character is 3 x 3 columns"), map);
		List<String> rows = rows(map);
		assertEquals(100, rows.size());
		assertEquals('#', rows.get(33).charAt(4 + 50));
		assertEquals('-', rows.get(13).charAt(4 + 13));
		assertTrue(rows.stream().allMatch(r -> r.endsWith("0?")));
	}

	@Test
	void mapFitsWhateverItsShape() {
		World w = new World();
		for (int[] size : new int[][] {{1, 1}, {100, 130}, {1, 20_000}, {20_000, 1}, {500, 40}}) {
			String map = SurveyMap.draw(new Survey(w, new Box(-1_000_000, 62, -1_000_000, -1_000_001 + size[0], 65, -1_000_001 + size[1])));
			assertTrue(map.length() <= SurveyMap.ROOM, size[0] + " x " + size[1] + ": " + map.length());
		}
		assertTrue(SurveyMap.draw(new Survey(w, new Box(0, 62, 0, 99, 65, 129))).contains("one column"));
	}

	/** One deep hole must not make all other heights look the same. */
	@Test
	void aPitDoesNotFlattenTheMap() {
		World w = new World().fill(5, 0, 5, 5, 63, 5, "air").set(5, -40, 5, "stone").set(6, 64, 5, "dirt");
		Survey s = new Survey(w, new Box(0, -60, 0, 19, 120, 19));
		String map = SurveyMap.draw(s);
		assertEquals("<10", "" + on(map, s, 5, 5) + on(map, s, 6, 5) + on(map, s, 7, 5));
	}

	/** A name that the game does not have is a mistake, or a block that got another name. */
	@Test
	void theGameHasAllThatTheListsName() {
		for (String id : Nature.named()) assertNotNull(SurveyTest.class.getResource("/assets/minecraft/blockstates/" + id + ".json"), id);
	}

	@Test
	void naturalGoesByTheIdAndTheDimension() {
		assertEquals(Nature.GROUND, Nature.of("blackstone", "the_nether"));
		assertEquals(Nature.BUILT, Nature.of("blackstone", "overworld"));
		assertEquals(Nature.GROUND, Nature.of("blackstone", "mod:mine"));
		assertEquals(Nature.BUILT, Nature.of("stripped_oak_log", "overworld"));
		assertEquals(Nature.PLANT, Nature.of("oak_log", "overworld"));
		assertEquals(Nature.BUILT, Nature.of("potted_oak_sapling", "overworld"));
		assertEquals(Nature.BUILT, Nature.of("smooth_sandstone", "overworld"));
		assertEquals(Nature.BUILT | Nature.NOTABLE, Nature.of("waxed_copper_chest", "overworld"));
	}
}
