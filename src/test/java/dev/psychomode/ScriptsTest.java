package dev.psychomode;

import dev.psychomode.script.ScriptFile;
import dev.psychomode.script.Scripts;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** The scripts folder as players leave it. */
class ScriptsTest {
	private static final String CODE = "// @name Granja de caña\n// @param count number 3\n// @background\nconst ñ = 1\n";

	@TempDir
	Path dir;

	private List<String> ids() {
		return new Scripts(dir).files().stream().map(ScriptFile::id).sorted().toList();
	}

	private void write(String name, Charset as, String before) throws IOException {
		Files.write(dir.resolve(name), (before + CODE).getBytes(as));
	}

	@Test
	void oneInAnotherEncodingHidesNoOther() throws IOException {
		write("a.ts", StandardCharsets.UTF_8, "");
		write("b.ts", Charset.forName("windows-1252"), "");
		write("c.ts", StandardCharsets.UTF_8, "");
		assertEquals(List.of("a", "b", "c"), ids());
	}

	/** As older editors and PowerShell save them. */
	@Test
	void theMarkAtTheStartHidesNoHeader() throws IOException {
		write("a.ts", StandardCharsets.UTF_8, "\uFEFF");
		write("b.ts", StandardCharsets.UTF_16LE, "\uFEFF");
		write("c.ts", StandardCharsets.UTF_16BE, "\uFEFF");
		assertEquals(List.of("a", "b", "c"), ids());
		for (String id : ids()) {
			ScriptFile f = new Scripts(dir).find(id);
			assertEquals("Granja de caña", f.name(), id);
			assertTrue(f.background(), id);
			assertEquals(1, f.params().size(), id);
			assertEquals(CODE, new Scripts(dir).code(id), id);
		}
	}
}