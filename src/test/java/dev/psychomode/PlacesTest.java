package dev.psychomode;

import dev.psychomode.api.Memory;
import dev.psychomode.api.Places;
import dev.psychomode.engine.ScriptError;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class PlacesTest {
	private static final Memory.Where WORLD = new Memory.Where("world", null, null, false);
	private static final Map<String, Object> MINE = Map.of("name", "The Mine", "use", "gather", "dimension", "the_nether",
		"from", Map.of("x", 10, "y", 5, "z", -20), "to", Map.of("x", 20, "y", 9, "z", -11));

	@TempDir
	Path dir;
	private Memory memory;
	private Places places;

	@BeforeEach
	void begin() {
		memory = Memory.open(dir, WORLD);
		places = new Places(memory);
	}

	@Test
	void aPlaceIsFoundHoweverItIsWritten() {
		places.set(" Home ", "overworld", 1, 64, -3, 1700);
		assertEquals(Map.of("name", "Home", "dimension", "overworld", "x", 1, "y", 64, "z", -3, "time", 1700L), places.get("hOME"));
		assertNull(places.get("hom"));
		places.set("HOME", "the_end", 5, 6, 7, 1800);
		assertEquals(1, places.list().size(), "the same name is the same place");
		assertEquals("the_end", places.get("home").get("dimension"));
	}

	@Test
	void isThereAfterARestart() {
		places.set("Zuhause ♥", "overworld", 1, 64, -3, 1700);
		assertNull(memory.flush());
		Map<?, ?> again = new Places(Memory.open(dir, WORLD)).get("zuhause ♥");
		assertEquals(64.0, again.get("y"));
		assertEquals("Zuhause ♥", again.get("name"));
	}

	@Test
	void isForgotten() {
		places.set("home", "overworld", 1, 64, -3, 1700);
		assertTrue(places.forget("Home"));
		assertFalse(places.forget("Home"));
		assertNull(places.get("home"));
		assertTrue(memory.all().isEmpty());
	}

	@Test
	void anAreaIsAPlaceToo() {
		memory.set("areas", List.of(MINE, "rubbish", Map.of("name", 3)));
		Map<?, ?> mine = places.get("the mine");
		assertEquals(List.of(15, 5, -16, "gather", "the_nether"), List.of(mine.get("x"), mine.get("y"), mine.get("z"), mine.get("use"), mine.get("dimension")));
		assertEquals(MINE.get("from"), mine.get("from"));
		places.set("home", "overworld", 1, 64, -3, 1700);
		assertEquals(List.of("home", "The Mine"), places.list().stream().map(p -> p.get("name")).toList());
	}

	@Test
	void aNameNeverMeansTwoThings() {
		memory.set("areas", List.of(MINE));
		assertThrows(ScriptError.class, () -> places.set("the mine", "overworld", 1, 64, -3, 1700));
		assertThrows(ScriptError.class, () -> places.forget("the mine"));
		assertNotNull(places.get("the mine"));
	}

	@Test
	void anAreaAllowsItsUseAndNothingElse() {
		assertFalse(places.allows("gather", "the_nether", 15, 7, -15), "no areas at all");
		memory.set("areas", List.of("rubbish", MINE, Map.of("use", "keep out", "dimension", "the_nether", "from", Map.of("x", 12, "y", 5, "z", -20), "to", Map.of("x", 13, "y", 9, "z", -11))));
		assertTrue(places.allows("gather", "the_nether", 10, 5, -20));
		assertTrue(places.allows("gather", "the_nether", 20, 9, -11), "its far corner is in it");
		assertFalse(places.allows("gather", "the_nether", 21, 9, -11));
		assertFalse(places.allows("storage", "the_nether", 10, 5, -20));
		assertFalse(places.allows("gather", "overworld", 10, 5, -20));
		assertFalse(places.allows("gather", "the_nether", 12, 7, -15), "to keep out counts for more");
		assertThrows(ScriptError.class, () -> places.allows("storrage", "the_nether", 10, 5, -20));
		assertThrows(ScriptError.class, () -> places.allows("keep out", "the_nether", 12, 7, -15));
	}

	@Test
	void namesThatWouldMislead() {
		for (String bad : List.of("", "  ", "10 64 -20", "a\nresult: done", "a\u2028b", "a\u202eb", "x".repeat(41))) {
			assertThrows(ScriptError.class, () -> places.set(bad, "overworld", 1, 64, -3, 1700), bad);
		}
		places.set("x".repeat(40), "overworld", 1, 64, -3, 1700);
		places.set("mine 2", "overworld", 1, 64, -3, 1700);
	}

	@Test
	void rubbishUnderItsKeyIsNoPlace() {
		memory.set("place home", Map.of("name", "home"));
		assertNull(places.get("home"));
		assertTrue(places.list().isEmpty());
		places.set("home", "overworld", 1, 64, -3, 1700);
		assertNotNull(places.get("home"));
	}

	@Test
	void thereIsAnEndToThem() {
		for (int i = 0; i < Places.MOST; i++) places.set("place " + i, "overworld", i, 64, 0, 1700);
		assertThrows(ScriptError.class, () -> places.set("one more", "overworld", 1, 64, 0, 1700));
		places.set("place 7", "overworld", 1, 65, 0, 1700);
		places.forget("place 8");
		places.set("one more", "overworld", 1, 64, 0, 1700);
	}
}
