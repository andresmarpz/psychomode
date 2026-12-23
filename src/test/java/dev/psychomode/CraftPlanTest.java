package dev.psychomode;

import dev.psychomode.act.CraftPlan;
import dev.psychomode.act.CraftPlan.Need;
import dev.psychomode.act.CraftPlan.Recipe;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

class CraftPlanTest {
	private final Map<String, List<Recipe>> book = new HashMap<>();
	private static final List<String> AT = List.of("crafting_table", "furnace");

	private void recipe(String made, int count, String at, Need... needs) {
		book.computeIfAbsent(made, k -> new ArrayList<>()).add(new Recipe(made, count, at, at != null && at.equals("furnace") ? 200 : 0, false, List.of(needs)));
	}

	private static Need of(int n, String... any) {
		return new Need(List.of(any), n);
	}

	{
		for (String wood : List.of("oak", "birch")) recipe(wood + "_planks", 4, null, of(1, wood + "_log", wood + "_wood"));
		for (String wood : List.of("oak", "birch")) recipe(wood + "_wood", 3, null, of(4, wood + "_log"));
		recipe("stick", 4, null, of(2, "oak_planks", "birch_planks"));
		recipe("crafting_table", 1, null, of(4, "oak_planks", "birch_planks"));
		recipe("iron_ingot", 1, null, of(9, "iron_nugget"));
		recipe("iron_ingot", 9, null, of(1, "iron_block"));
		recipe("iron_ingot", 1, "furnace", of(1, "raw_iron"));
		recipe("iron_nugget", 9, null, of(1, "iron_ingot"));
		recipe("iron_block", 1, "crafting_table", of(9, "iron_ingot"));
		recipe("raw_iron", 9, null, of(1, "raw_iron_block"));
		recipe("raw_iron_block", 1, "crafting_table", of(9, "raw_iron"));
		recipe("iron_pickaxe", 1, "crafting_table", of(3, "iron_ingot"), of(2, "stick"));
		recipe("white_wool", 1, null, of(1, "white_dye"), of(1, "red_wool", "white_wool"));
		recipe("red_wool", 1, null, of(1, "red_dye"), of(1, "red_wool", "white_wool"));
		recipe("white_wool", 1, null, of(4, "string"));
		recipe("glass", 1, "furnace", of(1, "sand"));
		recipe("bricks", 1, "stonecutter", of(1, "stone"));
	}

	private CraftPlan plan(String id, int n, Map<String, Integer> have) {
		CraftPlan plan = new CraftPlan(i -> book.getOrDefault(i, List.of()), AT, have).make(id, n);
		works(plan, id, n, have);
		return plan;
	}

	/** Does the steps and looks whether they go, with what is missing added. */
	private static void works(CraftPlan plan, String id, int n, Map<String, Integer> have) {
		Map<String, Integer> now = new HashMap<>(have);
		plan.missing().forEach((k, m) -> now.merge(k, m, Integer::sum));
		for (CraftPlan.Step s : plan.steps()) {
			assertEquals(0, s.count() % s.recipe().count());
			int sets = s.count() / s.recipe().count(), used = s.uses().values().stream().mapToInt(i -> i).sum();
			assertEquals(sets * s.recipe().needs().stream().mapToInt(Need::count).sum(), used, s.toString());
			s.uses().forEach((k, u) -> assertTrue(now.merge(k, -u, Integer::sum) >= 0, () -> "not enough " + k + " for " + s + " in " + plan.steps()));
			now.merge(s.recipe().id(), s.count(), Integer::sum);
		}
		assertTrue(now.merge(id, -n, Integer::sum) >= 0, () -> "not enough " + id);
		now.values().removeIf(i -> i == 0);
		assertEquals(now, plan.left());
	}

	private static List<String> made(CraftPlan p) {
		return p.steps().stream().map(s -> s.count() + " " + s.recipe().id()).toList();
	}

	@Test
	void makesWhatItIsMadeOfFirst() {
		CraftPlan p = plan("iron_pickaxe", 1, Map.of("oak_log", 1, "raw_iron", 3));
		assertEquals(Map.of(), p.missing());
		assertEquals(List.of("3 iron_ingot", "4 oak_planks", "4 stick", "1 iron_pickaxe"), made(p));
		assertEquals(Map.of("oak_planks", 2, "stick", 2), p.left());
	}

	@Test
	void namesWhatToGet() {
		assertEquals(Map.of("raw_iron", 3, "oak_log", 1), plan("iron_pickaxe", 1, Map.of()).missing());
		assertEquals(Map.of("sand", 5), plan("glass", 8, Map.of("glass", 3)).missing());
		assertEquals(Map.of("bricks", 1), plan("bricks", 1, Map.of("stone", 9)).missing(), "no stonecutter may be used");
	}

	@Test
	void usesUpDifferentKinds() {
		CraftPlan p = plan("crafting_table", 3, Map.of("oak_log", 1, "birch_log", 1, "birch_planks", 4));
		assertEquals(Map.of(), p.missing());
		assertEquals(Map.of("oak_log", 1), plan("crafting_table", 2, Map.of("birch_log", 1)).missing());
	}

	@Test
	void unpacksBlocksOnlyWhenThereAreSome() {
		assertEquals(List.of("9 iron_ingot"), made(plan("iron_ingot", 4, Map.of("iron_block", 1))));
		assertEquals(Map.of("raw_iron", 4), plan("iron_ingot", 4, Map.of()).missing());
		assertEquals(Map.of("raw_iron", 1), plan("iron_ingot", 3, Map.of("raw_iron", 1, "iron_nugget", 12)).missing());
	}

	@Test
	void doesNotDyeInCircles() {
		assertEquals(Map.of("string", 4), plan("white_wool", 1, Map.of()).missing());
		assertEquals(List.of("1 white_wool"), made(plan("white_wool", 1, Map.of("red_wool", 1, "white_dye", 1))));
	}

	/** Whatever there is and whatever is wanted, the steps go. */
	@Test
	void anyPlanWorks() {
		Random random = new Random(7);
		List<String> all = List.of("oak_log", "birch_log", "oak_wood", "oak_planks", "birch_planks", "stick", "iron_nugget", "iron_ingot", "iron_block", "raw_iron", "raw_iron_block", "red_wool", "white_dye", "string", "sand");
		List<String> wanted = List.copyOf(book.keySet());
		for (int i = 0; i < 3000; i++) {
			Map<String, Integer> have = new HashMap<>();
			for (int k = random.nextInt(6); k > 0; k--) have.put(all.get(random.nextInt(all.size())), 1 + random.nextInt(20));
			plan(wanted.get(random.nextInt(wanted.size())), 1 + random.nextInt(30), have);
		}
	}
}
