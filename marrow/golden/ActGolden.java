import dev.psychomode.act.CraftPlan;
import dev.psychomode.act.CraftPlan.Need;
import dev.psychomode.act.CraftPlan.Recipe;
import dev.psychomode.act.Wrist;

import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;

/**
 * Runs the original Wrist and CraftPlan on seeded inputs and writes them with what came of it to wrist.txt and craft.txt in
 * the folder named by the first argument. pm_act's golden_tests.blood reads them.
 */
public final class ActGolden {
	public static void main(String[] args) throws Exception {
		wrist(Path.of(args[0], "wrist.txt"));
		craft(Path.of(args[0], "craft.txt"));
	}

	private static void write(Path file, List<String> lines) throws IOException {
		Files.write(file, (String.join("\n", lines) + "\n").getBytes(StandardCharsets.US_ASCII));
	}

	// ---------- the wrist ----------

	private static String bits(double d) {
		return Long.toUnsignedString(Double.doubleToRawLongBits(d));
	}

	/** One wrist a line, then what is done with it: the kind, its inputs, and how far it moved and how fast it then is. */
	private static void wrist(Path file) throws IOException {
		List<String> out = new ArrayList<>();
		int done = 0;
		for (int i = 0; i < 120; i++) {
			Random r = new Random(100 + i);
			Wrist w = new Wrist();
			StringBuilder line = new StringBuilder();
			double camera = r.nextInt(3) == 0 ? 1 + r.nextInt(100) : 24;
			int fps = new int[] {20, 30, 60, 144, 240}[r.nextInt(5)];
			double aimX = angle(r), aimY = angle(r) / 2, atX = 0, atY = 0;
			for (int step = 0; step < 24; step++) {
				if (step > 0) line.append(' ');
				double dt = r.nextInt(8) == 0 ? new double[] {0, 1e-4, 0.05, 0.25, r.nextDouble() / 10}[r.nextInt(5)] : 1.0 / fps;
				int what = r.nextInt(20);
				if (what == 0) {
					w.stop();
					line.append("s");
				} else if (what < 5) {
					double[] moved = w.rest(dt, camera);
					atX += moved[0];
					atY += moved[1];
					line.append("r ").append(bits(dt)).append(' ').append(bits(camera)).append(' ').append(bits(moved[0])).append(' ').append(bits(moved[1])).append(' ').append(bits(w.speed()));
				} else {
					// Now and then it is to turn to something else, or is there but for a hair.
					if (r.nextInt(9) == 0) {
						aimX = angle(r);
						aimY = angle(r) / 2;
					}
					if (r.nextInt(30) == 0) {
						aimX = atX + (r.nextBoolean() ? 0 : 1e-10);
						aimY = atY;
					}
					double dx = aimX - atX, dy = aimY - atY;
					double[] moved = w.towards(dx, dy, dt, camera);
					atX += moved[0];
					atY += moved[1];
					line.append("t ").append(bits(dx)).append(' ').append(bits(dy)).append(' ').append(bits(dt)).append(' ').append(bits(camera)).append(' ')
						.append(bits(moved[0])).append(' ').append(bits(moved[1])).append(' ').append(bits(w.speed()));
				}
				done++;
			}
			out.add(line.toString());
		}
		write(file, out);
		System.out.println("wrist: " + out.size() + " wrists, " + done + " moves and stops");
	}

	private static double angle(Random r) {
		return switch (r.nextInt(8)) {
			case 0 -> (r.nextDouble() - 0.5) * 1e-3;
			case 1 -> (r.nextDouble() - 0.5) * 4;
			case 2 -> (r.nextDouble() - 0.5) * 3600;
			default -> (r.nextDouble() - 0.5) * 360;
		};
	}

	// ---------- the craft plan ----------

	private static final List<String> BLOCKS = List.of("crafting_table", "furnace", "stonecutter");
	private static int tired, lacking, several;

	/** The book of CraftPlanTest. */
	private static List<Recipe> testBook() {
		List<Recipe> book = new ArrayList<>();
		for (String wood : List.of("oak", "birch")) book.add(recipe(wood + "_planks", 4, null, of(1, wood + "_log", wood + "_wood")));
		for (String wood : List.of("oak", "birch")) book.add(recipe(wood + "_wood", 3, null, of(4, wood + "_log")));
		book.add(recipe("stick", 4, null, of(2, "oak_planks", "birch_planks")));
		book.add(recipe("crafting_table", 1, null, of(4, "oak_planks", "birch_planks")));
		book.add(recipe("iron_ingot", 1, null, of(9, "iron_nugget")));
		book.add(recipe("iron_ingot", 9, null, of(1, "iron_block")));
		book.add(recipe("iron_ingot", 1, "furnace", of(1, "raw_iron")));
		book.add(recipe("iron_nugget", 9, null, of(1, "iron_ingot")));
		book.add(recipe("iron_block", 1, "crafting_table", of(9, "iron_ingot")));
		book.add(recipe("raw_iron", 9, null, of(1, "raw_iron_block")));
		book.add(recipe("raw_iron_block", 1, "crafting_table", of(9, "raw_iron")));
		book.add(recipe("iron_pickaxe", 1, "crafting_table", of(3, "iron_ingot"), of(2, "stick")));
		book.add(recipe("white_wool", 1, null, of(1, "white_dye"), of(1, "red_wool", "white_wool")));
		book.add(recipe("red_wool", 1, null, of(1, "red_dye"), of(1, "red_wool", "white_wool")));
		book.add(recipe("white_wool", 1, null, of(4, "string")));
		book.add(recipe("glass", 1, "furnace", of(1, "sand")));
		book.add(recipe("bricks", 1, "stonecutter", of(1, "stone")));
		return book;
	}

	private static Recipe recipe(String made, int count, String at, Need... needs) {
		return new Recipe(made, count, at, at != null && at.equals("furnace") ? 200 : 0, false, List.of(needs));
	}

	private static Need of(int n, String... any) {
		return new Need(List.of(any), n);
	}

	/** Items i0 to in, with recipes in circles and out of them. */
	private static List<Recipe> randomBook(Random r, int items) {
		List<Recipe> book = new ArrayList<>();
		for (int i = 0; i < items; i++) {
			for (int k = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(3); k > 0; k--) {
				List<Need> needs = new ArrayList<>();
				for (int n = r.nextInt(12) == 0 ? 0 : 1 + r.nextInt(3); n > 0; n--) {
					List<String> any = new ArrayList<>();
					// Mostly of things with a lower number, so that there are long chains.
					for (int a = 1 + r.nextInt(3); a > 0; a--) {
						String o = "i" + (r.nextInt(3) == 0 || i == 0 ? r.nextInt(items + 3) : r.nextInt(i));
						if (!any.contains(o)) any.add(o);
					}
					needs.add(new Need(any, r.nextInt(5) == 0 ? 9 : 1 + r.nextInt(4)));
				}
				String at = r.nextBoolean() ? null : BLOCKS.get(r.nextInt(3));
				book.add(new Recipe("i" + i, r.nextInt(4) == 0 ? 9 : 1 + r.nextInt(4), at, 0, r.nextInt(8) == 0, needs));
			}
		}
		return book;
	}

	private static void craft(Path file) throws Exception {
		List<String> out = new ArrayList<>();
		List<Recipe> fixed = testBook();
		List<String> all = List.of("oak_log", "birch_log", "oak_wood", "oak_planks", "birch_planks", "stick", "iron_nugget", "iron_ingot", "iron_block", "raw_iron", "raw_iron_block", "red_wool", "white_dye", "string", "sand");
		List<String> wanted = fixed.stream().map(Recipe::id).distinct().toList();
		for (int i = 0; i < 150; i++) out.add(one(new Random(i), fixed, all, wanted, List.of("crafting_table", "furnace")));
		for (int i = 0; i < 350; i++) {
			Random r = new Random(10_000 + i);
			int items = 4 + r.nextInt(14);
			List<String> names = new ArrayList<>();
			for (int k = 0; k < items + 3; k++) names.add("i" + k);
			List<String> at = new ArrayList<>();
			for (String b : BLOCKS) if (r.nextInt(4) != 0) at.add(r.nextInt(at.size() + 1), b);
			out.add(one(r, randomBook(r, items), names, names.subList(0, items), at));
		}
		write(file, out);
		System.out.println("craft: " + out.size() + " plans, " + lacking + " with something missing, " + several + " with several steps, " + tired + " gave up trying");
	}

	private static String one(Random r, List<Recipe> book, List<String> all, List<String> wanted, List<String> at) throws Exception {
		Map<String, Integer> have = new java.util.LinkedHashMap<>();
		for (int k = r.nextInt(8); k > 0; k--) have.put(all.get(r.nextInt(all.size())), 1 + r.nextInt(r.nextInt(10) == 0 ? 2000 : 30));
		StringBuilder line = new StringBuilder();
		line.append(at.size());
		for (String b : at) line.append(' ').append(b);
		line.append(' ').append(book.size());
		for (Recipe x : book) {
			line.append(' ').append(x.id()).append(' ').append(x.count()).append(' ').append(x.at() == null ? "-" : x.at()).append(' ').append(x.ticks())
				.append(' ').append(x.odd() ? 1 : 0).append(' ').append(x.needs().size());
			for (Need n : x.needs()) {
				line.append(' ').append(n.count()).append(' ').append(n.any().size());
				for (String o : n.any()) line.append(' ').append(o);
			}
		}
		pairs(line, have);
		CraftPlan plan = new CraftPlan(id -> book.stream().filter(x -> x.id().equals(id)).toList(), at, have);
		int makes = r.nextInt(4) == 0 ? 2 + r.nextInt(2) : 1;
		line.append(' ').append(makes);
		for (int i = 0; i < makes; i++) {
			String id = wanted.get(r.nextInt(wanted.size()));
			int count = 1 + r.nextInt(r.nextInt(10) == 0 ? 2000 : 30);
			plan.make(id, count);
			line.append(' ').append(id).append(' ').append(count);
		}
		Field looked = CraftPlan.class.getDeclaredField("looked");
		looked.setAccessible(true);
		int tries = looked.getInt(plan);
		if (tries >= 1000) tired++;
		List<CraftPlan.Step> steps = plan.steps();
		if (steps.size() > 1) several++;
		if (!plan.missing().isEmpty()) lacking++;
		// From here on: what came of it.
		line.append(" = ").append(tries).append(' ').append(steps.size());
		for (CraftPlan.Step s : steps) {
			line.append(' ').append(book.indexOf(s.recipe())).append(' ').append(s.count());
			pairs(line, s.uses());
		}
		pairs(line, plan.missing());
		// What is left has no order.
		pairs(line, new TreeMap<>(plan.left()));
		return line.toString();
	}

	private static void pairs(StringBuilder line, Map<String, Integer> map) {
		line.append(' ').append(map.size());
		map.forEach((k, v) -> line.append(' ').append(k).append(' ').append(v));
	}
}
