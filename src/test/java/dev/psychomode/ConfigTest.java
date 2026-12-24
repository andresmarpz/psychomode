package dev.psychomode;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class ConfigTest {
	@TempDir
	Path dir;

	@Test
	void damagedSettingsAreKept() throws IOException {
		Path file = dir.resolve("psychomode.json");
		Files.writeString(file, "{ \"placesPerSecond\": 12, \"overlay\": ");
		assertEquals(8, Config.read(file).placesPerSecond, "the default");
		assertEquals(Files.readString(file), Files.readString(dir.resolve("psychomode.json.damaged")));
		Files.writeString(file, "{ \"placesPerSecond\": 12 }");
		assertEquals(12, Config.read(file).placesPerSecond);
		assertEquals(8, Config.read(dir.resolve("none.json")).placesPerSecond);
	}

	@Test
	void onlyWhoIsNewIsToldOfThePanel() throws IOException {
		Path file = dir.resolve("psychomode.json");
		assertFalse(Config.read(file).knowsPanel(), "on the first start");
		Files.writeString(file, "{ \"installed\": { \"gather.ts\": \"00\" } }");
		assertFalse(Config.read(file).knowsPanel(), "installed, but nothing chosen");
		for (String known : new String[] {"\"greeted\": true", "\"params\": { \"gather\": { \"count\": 8 } }", "\"autostart\": [\"guard\"]"}) {
			Files.writeString(file, "{ " + known + " }");
			assertTrue(Config.read(file).knowsPanel(), known);
		}
	}
}