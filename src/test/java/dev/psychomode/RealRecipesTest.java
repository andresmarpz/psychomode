package dev.psychomode;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.psychomode.act.CraftPlan;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.lang.management.ThreadMXBean;
import java.net.URI;
import java.nio.file.FileSystem;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/** Plans with the recipes of the game itself, read from its files without starting it. */
class RealRecipesTest {
	private static final Map<String, List<CraftPlan.Recipe>> BOOK = new HashMap<>();

	@BeforeAll
	static void read() throws Exception {
		URI jar = net.minecraft.world.item.Item.class.getResource("/data/minecraft/recipe/stick.json").toURI();
		try (FileSystem files = FileSystems.newFileSystem(URI.create(jar.toString().split("!")[0]), Map.of()); Stream<Path> all = Files.walk(files.getPath("/data/minecraft/recipe"))) {
			for (Path p : all.filter(p -> p.toString().endsWith(".json")).sorted().toList()) recipe(files, JsonParser.parseString(Files.readString(p)).getAsJsonObject());
		}
		assertTrue(BOOK.size() > 700, "only " + BOOK.size());
	}

	private static void recipe(FileSystem files, JsonObject r) throws IOException {
		String at = switch (r.get("type").getAsString().replace("minecraft:", "")) {
			case "crafting_shaped", "crafting_shapeless" -> "crafting_table";
			case "smelting" -> "furnace";
			case "blasting" -> "blast_furnace";
			case "stonecutting" -> "stonecutter";
			default -> null;
		};
		if (at == null) return;
		List<Set<String>> cells = new ArrayList<>();
		if (r.has("pattern")) {
			for (JsonElement row : r.getAsJsonArray("pattern")) for (char c : row.getAsString().toCharArray()) if (c != ' ') cells.add(any(files, r.getAsJsonObject("key").get(String.valueOf(c))));
		} else if (r.has("ingredients")) {
			for (JsonElement e : r.getAsJsonArray("ingredients")) cells.add(any(files, e));
		} else {
			cells.add(any(files, r.get("ingredient")));
		}
		Map<Set<String>, Integer> count = new LinkedHashMap<>();
		for (Set<String> c : cells) count.merge(c, 1, Integer::sum);
		JsonElement made = r.get("result");
		String id = (made.isJsonObject() ? made.getAsJsonObject().get("id").getAsString() : made.getAsString()).replace("minecraft:", "");
		int n = made.isJsonObject() && made.getAsJsonObject().has("count") ? made.getAsJsonObject().get("count").getAsInt() : 1;
		boolean odd = CraftPlan.odd(cells.stream().flatMap(Collection::stream).toList(), i -> i.matches(".*_(pickaxe|axe|shovel|hoe|sword|spear|helmet|chestplate|leggings|boots|horse_armor|nautilus_armor)"));
		BOOK.computeIfAbsent(id, k -> new ArrayList<>()).add(new CraftPlan.Recipe(id, n, at, 0, odd, count.entrySet().stream().map(e -> new CraftPlan.Need(e.getKey(), e.getValue())).toList()));
	}

	private static Set<String> any(FileSystem files, JsonElement e) throws IOException {
		Set<String> out = new LinkedHashSet<>();
		if (e instanceof JsonArray many) for (JsonElement one : many) out.addAll(any(files, one));
		else if (!e.getAsString().startsWith("#")) out.add(e.getAsString().replace("minecraft:", ""));
		else {
			String tag = e.getAsString().substring(1).replace("minecraft:", "");
			for (JsonElement v : JsonParser.parseString(Files.readString(files.getPath("/data/minecraft/tags/item/" + tag + ".json"))).getAsJsonObject().getAsJsonArray("values")) out.addAll(any(files, v));
		}
		return out;
	}

	private static CraftPlan plan(String id, int n, Map<String, Integer> have) {
		CraftPlan plan = new CraftPlan(i -> BOOK.getOrDefault(i, List.of()), List.of("crafting_table", "furnace"), have).make(id, n);
		CraftPlanTest.works(plan, id, n, have);
		return plan;
	}

	@Test
	void aPickaxeFromTheGroundUp() {
		Map<String, Integer> have = Map.of("oak_log", 3, "cobblestone", 8, "raw_iron", 3, "coal", 1);
		for (String id : List.of("iron_pickaxe", "furnace", "crafting_table", "stick", "chest", "torch")) assertEquals(Map.of(), plan(id, 1, have).missing(), id);
	}

	@Test
	void namesWhatIsFoundInTheWorld() {
		assertEquals(Map.of("redstone", 2, "raw_iron", 2), plan("piston", 2, Map.of("cobblestone", 64, "oak_planks", 6)).missing());
		assertEquals(Map.of("sand", 6), plan("glass_pane", 16, Map.of()).missing());
		assertEquals(Map.of("raw_iron", 5, "oak_log", 2), plan("hopper", 1, Map.of()).missing().entrySet().stream().collect(java.util.stream.Collectors.toMap(e -> e.getKey().replaceAll("^[a-z_]+_log$", "oak_log"), Map.Entry::getValue)));
		assertEquals(Map.of("diamond", 9), plan("diamond_block", 1, Map.of()).missing());
		assertEquals(Map.of("raw_iron", 1), plan("iron_nugget", 5, Map.of()).missing());
		assertEquals(Map.of("raw_iron", 9), plan("iron_block", 1, Map.of()).missing());
		assertEquals(Map.of("string", 4), plan("white_wool", 1, Map.of()).missing());
		assertEquals(Map.of("cobblestone", 16), plan("stone_bricks", 16, Map.of()).missing());
	}

	/** Every item of the game, from nothing and from a mixed chest, in no time. */
	@Test
	void everyItemHasAPlan() {
		Map<String, Integer> chest = new HashMap<>();
		for (String id : List.of("oak_log", "birch_planks", "iron_ingot", "iron_nugget", "gold_block", "raw_copper", "redstone", "white_wool", "red_dye", "bone_meal", "cobblestone", "sand", "coal", "stick", "string", "leather", "diamond", "quartz")) chest.put(id, 40);
		// Its own computing time: beside other work on the computer a plan can wait for seconds.
		ThreadMXBean clock = ManagementFactory.getThreadMXBean();
		long began = clock.getCurrentThreadCpuTime(), longest = 0;
		String slowest = "";
		for (String id : BOOK.keySet()) {
			for (Map<String, Integer> have : List.of(Map.<String, Integer>of(), chest)) {
				long at = clock.getCurrentThreadCpuTime();
				CraftPlan p = plan(id, 70, have);
				long took = clock.getCurrentThreadCpuTime() - at;
				if (took > longest) {
					longest = took;
					slowest = id;
				}
				assertTrue(p.missing().keySet().stream().noneMatch(m -> m.endsWith("_ore")), () -> id + " wants " + p.missing());
			}
		}
		System.out.printf("%d plans in %d ms, the slowest %s in %d ms%n", BOOK.size() * 2, (clock.getCurrentThreadCpuTime() - began) / 1_000_000, slowest, longest / 1_000_000);
		assertTrue(longest < 2_000_000_000L, slowest + " took " + longest / 1_000_000 + " ms");
	}
}
