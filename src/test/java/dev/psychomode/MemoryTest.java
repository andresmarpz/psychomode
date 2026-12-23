package dev.psychomode;

import dev.psychomode.api.Memory;
import dev.psychomode.api.Memory.Start;
import dev.psychomode.api.Memory.Where;
import dev.psychomode.engine.ScriptError;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class MemoryTest {
	@TempDir
	Path dir;
	private final Where world = new Where("world_Home", "aaaa", "world_Home", false);

	private Memory open(Where where) {
		return Memory.open(dir, where);
	}

	private List<String> files() throws IOException {
		try (var all = Files.list(dir)) {
			return all.map(p -> p.getFileName().toString()).sorted().toList();
		}
	}

	private static Map<String, Object> chest(int seen) {
		return Map.of("items", Map.of("dirt", 64, "what", "x".repeat(900)), "seen", seen);
	}

	@Test
	void isThereAgain() {
		Memory m = open(world);
		assertEquals(Start.KNOWN, m.start(), "a new world is nothing to tell of");
		m.set("areas", List.of(Map.of("name", "Größe \"x\"\n")));
		m.set("gone", 1);
		m.set("gone", null);
		assertNull(m.flush());
		Memory again = open(world);
		assertEquals(Start.KNOWN, again.start());
		assertEquals(Map.of("areas", List.of(Map.of("name", "Größe \"x\"\n"))), again.all());
	}

	@Test
	void aFileFromBeforeGoesOn() throws IOException {
		Files.writeString(dir.resolve("world_Home.json"), "{\"areas\":[1]}");
		Memory m = open(world);
		assertEquals(Start.KNOWN, m.start());
		assertEquals(List.of(1.0), m.get("areas", null));
		assertNull(m.flush());
		assertEquals(List.of(1.0), open(world).get("areas", null), "also the time after");
	}

	@Test
	void anotherWorldOfTheSameNameBeginsEmptyAndSaysSoOnce() {
		Memory m = open(world);
		m.set("areas", 1);
		m.flush();
		Where other = new Where("world_Home", "bbbb", "world_Home", false);
		Memory o = open(other);
		assertEquals(Start.OTHER, o.start());
		assertNull(o.get("areas", null));
		o.flush();
		assertEquals(Start.KNOWN, open(other).start());
		assertEquals(1.0, open(world).get("areas", null), "the first one is still there");
	}

	@Test
	void onlyTheFirstOfTwoRealmsOfOneNameTakesTheOldFile() throws IOException {
		Files.writeString(dir.resolve("realm_Friends.json"), "{\"areas\":[1]}");
		Where first = new Where("realm_11", "1", "realm_Friends", false), second = new Where("realm_22", "1", "realm_Friends", false);
		assertEquals(Start.KNOWN, open(first).start());
		Memory m = open(second);
		assertEquals(Start.OTHER, m.start());
		assertNull(m.get("areas", null));
		assertEquals(List.of(1.0), open(first).get("areas", null));
		assertEquals(Start.OTHER, open(new Where("realm_11", "2", "realm_Friends", false)).start(), "another world of the first");
	}

	@Test
	void aDamagedFileIsSetAsideAndTold() throws IOException {
		Path file = dir.resolve("world_Home.aaaa.json");
		for (byte[] bad : List.of("".getBytes(), "{\"areas\":[1".getBytes(), "[1]".getBytes(), "nothing".getBytes(), new byte[2000], new byte[] {'{', '"', (byte) 0xff, '"', ':', '1', '}'}, "[".repeat(100_000).getBytes())) {
			Files.write(file, bad);
			Memory m = open(world);
			assertEquals(Start.BROKEN, m.start());
			assertTrue(m.all().isEmpty());
			assertArrayEquals(bad, Files.readAllBytes(dir.resolve(m.aside())), "nothing of it is lost");
			m.set("areas", 2);
			m.flush();
			assertEquals(Start.KNOWN, open(world).start());
		}
		assertEquals(8, files().size());
	}

	@Test
	void aFileThatCantBeOpenedIsLeftAlone() throws IOException {
		// A folder in its place can be neither read nor replaced by a file, on every system.
		Path file = dir.resolve("world_Home.aaaa.json");
		Files.createDirectories(file.resolve("inside"));
		Memory m = open(world);
		assertEquals(Start.CLOSED, m.start());
		m.set("areas", 1);
		assertEquals(1, m.get("areas", null));
		assertNull(m.flush());
		assertEquals(List.of("world_Home.aaaa.json"), files());
	}

	@Test
	void withoutANameNothingIsKept() throws IOException {
		Memory m = open(new Where(null, null, null, false));
		assertEquals(Start.NOWHERE, m.start());
		m.set("areas", 1);
		m.flush();
		assertEquals(List.of(), files());
	}

	@Test
	void whatCouldNotBeWrittenIsWrittenLater() throws IOException {
		Memory m = open(world);
		Path part = dir.resolve("world_Home.aaaa.json.part");
		Files.createDirectories(part.resolve("inside"));
		m.set("areas", 1);
		assertNotNull(m.flush());
		assertTrue(m.failures() > 0);
		Files.delete(part.resolve("inside"));
		Files.delete(part);
		assertNull(m.flush());
		assertEquals(0, m.failures());
		assertEquals(1.0, open(world).get("areas", null));
	}

	@Test
	void aStopWhileItWritesLeavesTheOldOne() throws IOException {
		Memory m = open(world);
		m.set("areas", 1);
		m.flush();
		Files.writeString(dir.resolve("world_Home.aaaa.json.part"), "{\"areas\":[");
		assertEquals(1.0, open(world).get("areas", null));
	}

	@Test
	void itIsWrittenByItselfAfterASecond() throws Exception {
		Memory m = open(world);
		m.set("areas", 1);
		for (int i = 0; i < 19; i++) m.tick();
		assertEquals(List.of(), files());
		m.tick();
		for (int i = 0; i < 500 && !files().equals(List.of("world_Home.aaaa.json")); i++) Thread.sleep(10);
		assertEquals(1.0, open(world).get("areas", null));
	}

	@Test
	void whenItIsFullTheOldestChestsGoAndNothingElse() {
		Memory m = open(world);
		m.set("areas", List.of("keep out"));
		m.set("job wall", "x".repeat(50_000));
		for (int i = 0; i < 2000; i++) m.set("chest overworld " + i + " 64 0", chest(1000 + i));
		assertNotNull(m.get("areas", null));
		assertNotNull(m.get("job wall", null));
		assertNull(m.get("chest overworld 0 64 0", null));
		assertNotNull(m.get("chest overworld 1999 64 0", null));
		assertNotNull(m.get("chest overworld 1900 64 0", null));
		assertNull(m.flush());
		assertTrue(dir.resolve("world_Home.aaaa.json").toFile().length() <= Memory.LIMIT + 10);
		assertEquals(m.all().keySet(), open(world).all().keySet());
	}

	@Test
	void whatMayNotGoIsRefusedWhenItIsFull() {
		Memory m = open(world);
		m.set("areas", "a".repeat(150_000));
		m.set("chest overworld 1 64 0", chest(1));
		assertThrows(ScriptError.class, () -> m.set("job wall", "x".repeat(125_000)));
		assertNull(m.get("job wall", null));
		assertNotNull(m.get("chest overworld 1 64 0", null), "nothing goes for something that does not fit anyway");
		m.set("areas", "a");
		m.set("job wall", "x".repeat(125_000));
		assertNotNull(m.get("job wall", null));
	}

	@Test
	void whatCantBeWrittenIsAnErrorOfTheScript() {
		Memory m = open(world);
		m.set("n", 1);
		assertThrows(ScriptError.class, () -> m.set("n", Double.NaN));
		assertEquals(1, m.get("n", null));
		assertNull(m.flush());
	}

	/** Windows gives no other program's file away. */
	@Test
	void aFileThatIsHeldForAMomentIsNoLoss() throws Exception {
		Memory m = open(world);
		m.set("areas", 1);
		m.flush();
		m.set("areas", 2);
		try (FileChannel held = FileChannel.open(dir.resolve("world_Home.aaaa.json"), StandardOpenOption.READ)) {
			m.flush();
		}
		assertNull(m.flush());
		assertEquals(2.0, open(world).get("areas", null));
	}
}
