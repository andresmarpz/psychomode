package dev.psychomode;

import dev.psychomode.script.Checked;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class CheckedTest {
	@TempDir
	Path dir;
	private Checked checked;
	private int checks;

	@BeforeEach
	void begin() throws IOException {
		Files.writeString(dir.resolve("lib.ts"), "export const a = 1");
		checked = new Checked(dir);
	}

	private String errors(String code, String args) {
		return checked.errors("agent.ts", code, args, () -> "error " + ++checks);
	}

	@Test
	void theSameCodeIsCheckedOnce() {
		assertEquals("error 1", errors("a", ""));
		assertEquals("error 1", errors("a", ""));
	}

	@Test
	void otherCodeOrOptionsAreChecked() {
		errors("a", "");
		assertEquals("error 2", errors("b", ""));
		assertEquals("error 3", errors("a", "{ n: number }"));
	}

	@Test
	void aChangedNewOrLostFileAsksForAnotherCheck() throws IOException {
		errors("a", "");
		Files.writeString(dir.resolve("lib.ts"), "export const a = 'text'");
		assertEquals("error 2", errors("a", ""));
		Files.createDirectories(dir.resolve("deep/er"));
		Files.writeString(dir.resolve("deep/er/new.ts"), "");
		assertEquals("error 3", errors("a", ""));
		Files.delete(dir.resolve("deep/er/new.ts"));
		assertEquals("error 4", errors("a", ""));
		assertEquals("error 4", errors("a", ""));
	}

	@Test
	void aFileThatChangesDuringTheCheckAsksForAnother() {
		checked.errors("agent.ts", "a", "", () -> {
			try {
				Files.writeString(dir.resolve("lib.ts"), "export const other = 2");
			} catch (IOException e) {
				throw new AssertionError(e);
			}
			return "of the old one";
		});
		assertEquals("error 1", errors("a", ""));
	}

	@Test
	void aCheckThatFailedIsTriedAgain() {
		assertNull(checked.errors("agent.ts", "a", "", () -> null));
		assertEquals("error 1", errors("a", ""));
	}
}
