package dev.psychomode;

import com.google.gson.Gson;
import dev.psychomode.api.Chests;
import dev.psychomode.api.Memory;
import dev.psychomode.engine.ScriptError;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ChestsTest {
	private static final Memory.Where WORLD = new Memory.Where("world", null, null, false);

	@TempDir
	Path dir;
	private Memory memory;

	@BeforeEach
	void begin() {
		memory = Memory.open(dir, WORLD);
	}

	private void chest(String dimension, int x, int size, int seen, Map<String, Object> items) {
		memory.set("chest " + dimension + " " + x + " 64 0", Map.of("x", x, "y", 64, "z", 0, "block", "chest", "size", size, "used", items.size(), "items", items, "seen", seen));
	}

	private void area(String use, String dimension, int from, int to) {
		memory.set("areas", List.of(Map.of("name", "a", "use", use, "dimension", dimension, "from", Map.of("x", from, "y", 60, "z", -1), "to", Map.of("x", to, "y", 70, "z", 1))));
	}

	private List<Object> places() {
		return Chests.seen(memory, null).stream().map(c -> c.get("x")).toList();
	}

	@Test
	void theLastSeenComesFirstWithItsDimension() {
		chest("overworld", 1, 27, 100, Map.of("dirt", 3));
		chest("the_nether", 2, 27, 200, Map.of("dirt", 4));
		assertEquals(List.of(2, 1), places());
		assertEquals("the_nether", Chests.seen(memory, null).getFirst().get("dimension"));
		assertEquals(Map.of("dirt", 4), Chests.seen(memory, null).getFirst().get("items"));
	}

	@Test
	void byAnItemWhateverIsOnIt() {
		chest("overworld", 1, 27, 100, Map.of("enchanted_book mending 1", 1, "dirt", 2));
		chest("overworld", 2, 27, 100, Map.of("book", 1));
		assertEquals(List.of(1), Chests.seen(memory, "enchanted_book"::equals).stream().map(c -> c.get("x")).toList());
		assertEquals(2, Chests.seen(memory, "enchanted_book"::equals).getFirst().get("items") instanceof Map<?, ?> m ? m.size() : 0, "with all that is in it");
		assertTrue(Chests.seen(memory, "mending"::equals).isEmpty());
	}

	@Test
	void whatIsInAnAreaToKeepOutOfIsNotTold() {
		chest("overworld", 5, 27, 100, Map.of("dirt", 3));
		assertEquals(List.of(5), places());
		area("keep out", "overworld", 5, 9);
		assertEquals(List.of(), places(), "also when it was noted before");
		area("keep out", "the_nether", 5, 9);
		assertEquals(List.of(5), places());
		area("storage", "overworld", 5, 9);
		assertEquals(List.of(5), places());
		area("keep out", "overworld", 6, 9);
		assertEquals(List.of(5), places());
	}

	@Test
	void norIsADoubleChestThatMayReachIntoOne() {
		chest("overworld", 5, 54, 100, Map.of("dirt", 3));
		area("keep out", "overworld", 6, 9);
		assertEquals(List.of(), places());
		area("keep out", "overworld", 7, 9);
		assertEquals(List.of(5), places());
	}

	private static final Map<String, Object> AT = Map.of("x", 1, "y", 64, "z", 0), BESIDE = Map.of("x", 2, "y", 64, "z", 0);

	private void note(Map<String, Object> other, int size, List<Map<String, Object>> items) {
		Chests.note(memory, "overworld", AT, other, "chest", size, items, id -> id.equals("filled_map") ? 64 : 16, 500);
	}

	@Test
	void isNotedAsTheScriptsDoIt() {
		note(null, 27, List.of(Map.of("id", "egg", "count", 16), Map.of("id", "egg", "count", 3), Map.of("id", "filled_map", "count", 1), Map.of("id", "filled_map", "count", 1)));
		assertEquals(Map.of("x", 1, "y", 64, "z", 0, "block", "chest", "size", 27, "used", 4, "items", Map.of("egg", 19, "filled_map", 2), "seen", 500L, "odd", Map.of("filled_map", 2)),
			memory.get("chest overworld 1 64 0", null));
		note(null, 27, List.of());
		assertEquals(Map.of("x", 1, "y", 64, "z", 0, "block", "chest", "size", 27, "used", 0, "items", Map.of(), "seen", 500L), memory.get("chest overworld 1 64 0", null));
	}

	@Test
	void nothingIsNotedWhereToKeepOut() {
		area("keep out", "overworld", 2, 9);
		note(BESIDE, 54, List.of());
		assertNull(memory.get("chest overworld 1 64 0", null), "the other half is in it");
		area("keep out", "overworld", 0, 1);
		note(null, 27, List.of());
		assertNull(memory.get("chest overworld 1 64 0", null));
		area("keep out", "the_nether", 0, 1);
		note(null, 27, List.of());
		assertNotNull(memory.get("chest overworld 1 64 0", null));
	}

	private boolean fits(String key, Object value) {
		try {
			memory.set(key, value);
			return true;
		} catch (ScriptError full) {
			return false;
		}
	}

	/** Nobody asked for the note, so nobody could catch its error: the game would end. */
	@Test
	void aNoteThatCantBeMadeHurtsNobody() {
		int n = 0;
		for (int size = Memory.LIMIT; size > 0; size /= 2) if (fits("job " + n, "x".repeat(size))) n++;
		List<Map<String, Object>> small = List.of(Map.of("id", "egg", "count", 1)), large = List.of(Map.of("id", "egg", "count", 1, "name", "x".repeat(5000)));
		assertThrows(ScriptError.class, () -> note(null, 27, small), "it is full, or this tests nothing");
		assertFalse(Safely.run("test", () -> note(null, 27, small)));
		// Just enough room for the small one.
		while (!Safely.run("test", () -> note(null, 27, small))) memory.set("job " + --n, null);
		Object before = memory.get("chest overworld 1 64 0", null);
		assertNotNull(before);
		assertFalse(Safely.run("test", () -> note(null, 27, large)));
		assertEquals(before, memory.get("chest overworld 1 64 0", null), "what was known stays");
		for (Map<String, Object> odd : List.of(Map.<String, Object>of("id", "egg"), Map.<String, Object>of("count", 1), Map.<String, Object>of("id", "box", "count", 1, "contents", List.of("rubbish")))) {
			assertThrows(RuntimeException.class, () -> note(null, 27, List.of(odd)), odd.toString());
			assertFalse(Safely.run("test", () -> note(null, 27, List.of(odd))));
			assertEquals(before, memory.get("chest overworld 1 64 0", null));
		}
	}
	/** The scripts' side of it is in kinds.test.ts. */
	@Test
	void stacksAreCalledWhatTheScriptsCallThem() throws IOException {
		List<?> all = new Gson().fromJson(Files.readString(Path.of("src/test/scripts/kinds.json")), List.class);
		assertFalse(all.isEmpty());
		for (Object o : all) assertEquals(((Map<?, ?>) o).get("kind"), Chests.kind((Map<?, ?>) ((Map<?, ?>) o).get("item")));
	}

	@Test
	void whatIsNotSureIsLeftOut() {
		chest("overworld", 1, 27, 0, Map.of("dirt", 3));
		memory.set("chest overworld 2 64 0", "rubbish");
		memory.set("chest", Map.of("x", 1, "y", 1, "z", 1, "items", Map.of(), "seen", 5));
		memory.set("areas", "rubbish");
		assertEquals(List.of(), places());
	}
}
