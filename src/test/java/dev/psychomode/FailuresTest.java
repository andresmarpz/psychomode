package dev.psychomode;

import dev.psychomode.api.Failures;
import dev.psychomode.api.Memory;
import dev.psychomode.engine.ScriptError;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class FailuresTest {
	private static final Memory.Where WORLD = new Memory.Where("world", null, null, false);
	private static final long NOW = 1_800_000_000, HOUR = 3600;

	@TempDir
	Path dir;
	private Memory memory;

	@BeforeEach
	void begin() {
		memory = Memory.open(dir, WORLD);
	}

	private void fail(int x, String what, long now) {
		Failures.note(memory, "overworld", x, 64, 0, what, "no way", now);
	}

	private Map<?, ?> ask(int x, String what, long now) {
		return Failures.ask(memory, "overworld", x, 64, 0, what, now);
	}

	@Test
	void isKnownForADayAndCounted() {
		assertNull(ask(1, "open", NOW));
		fail(1, "open", NOW);
		assertEquals(Map.of("why", "no way", "time", NOW, "times", 1), ask(1, "open", NOW + 23 * HOUR));
		assertNull(ask(1, "open", NOW + 25 * HOUR));
		fail(1, "open", NOW + 23 * HOUR);
		assertEquals(2, ask(1, "open", NOW + 25 * HOUR).get("times"), "a day from the last time");
		fail(1, "open", NOW + 90 * HOUR);
		assertEquals(1, ask(1, "open", NOW + 90 * HOUR).get("times"), "what is forgotten does not count");
	}

	@Test
	void onlyThatPlaceAndThatThing() {
		fail(1, "open", NOW);
		assertNull(ask(1, "dig", NOW));
		assertNull(ask(2, "open", NOW));
		assertNull(Failures.ask(memory, "the_nether", 1, 64, 0, "open", NOW));
	}

	@Test
	void isForgottenOnceItWorked() {
		fail(1, "open", NOW);
		Failures.forget(memory, "overworld", 1, 64, 0, "open");
		assertNull(ask(1, "open", NOW));
		assertTrue(memory.all().isEmpty());
	}

	@Test
	void isThereAfterARestart() {
		fail(1, "open", NOW);
		fail(1, "open", NOW);
		assertNull(memory.flush());
		memory = Memory.open(dir, WORLD);
		fail(1, "open", NOW);
		assertEquals(3, ask(1, "open", NOW).get("times"));
	}

	@Test
	void thereIsAnEndToThem() {
		memory.set("areas", List.of(1));
		for (int i = 0; i < Failures.MOST + 20; i++) fail(i, "open", NOW + i);
		assertEquals(Failures.MOST + 1, memory.all().size());
		assertNull(ask(19, "open", NOW + 600));
		assertNotNull(ask(20, "open", NOW + 600));
		fail(9999, "open", NOW + 48 * HOUR);
		assertEquals(2, memory.all().size(), "the old ones go with the next");
	}

	@Test
	void theyMakeRoomForWhatMattersMore() {
		for (int i = 0; i < 400; i++) Failures.note(memory, "overworld", i, 64, 0, "open", "x".repeat(300), NOW + i);
		memory.set("areas", "a".repeat(200_000));
		assertNotNull(memory.get("areas", null));
		assertNull(ask(0, "open", NOW));
		assertNotNull(ask(399, "open", NOW));
	}

	@Test
	void aClockThatWasSetBack() {
		fail(1, "open", NOW + 1000 * HOUR);
		assertNull(ask(1, "open", NOW));
	}

	@Test
	void whatMakesNoSense() {
		for (String bad : List.of("", " ", "a\nb", "x".repeat(41))) assertThrows(ScriptError.class, () -> fail(1, bad, NOW));
	}
}