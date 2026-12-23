package dev.psychomode;

import dev.psychomode.api.Api;
import dev.psychomode.engine.Wire;
import dev.psychomode.script.ScriptFile;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;

class ScriptTest {
	private static String resource(String name) throws IOException {
		try (InputStream in = ScriptTest.class.getResourceAsStream("/psychomode/" + name)) {
			assertNotNull(in, name);
			return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
		}
	}

	@Test
	void readsTheHeader() {
		ScriptFile f = ScriptFile.parse("farm/tree-farmer.ts", """
			// @name Tree farmer
			// @description Cuts trees.
			// @param radius number 16 How far it looks
			// @param tool choice(axe|hand) hand
			// @param note text "two words" Help
			// @background
			const x = 1
			// @library
			""");
		assertEquals("Tree farmer", f.name());
		assertEquals("farm/tree-farmer", f.id());
		assertTrue(f.background());
		assertFalse(f.library(), "only the comment at the top counts");
		assertEquals(3, f.params().size());
		assertEquals("How far it looks", f.params().getFirst().help());
		assertEquals(Map.of("radius", 16.0, "tool", "hand", "note", "two words"), f.args(null, null));
		assertEquals(4.0, f.args(Map.of("radius", 4.0), null).get("radius"));
		assertEquals(5.0, f.args(Map.of("radius", 4.0), Map.of("radius", 5.0)).get("radius"));
		assertEquals("axe", f.args(Map.of("tool", "gone"), null).get("tool"));
	}

	@Test
	void optionsHaveTypes() {
		ScriptFile f = ScriptFile.parse("a.ts", """
			// @param radius number 16
			// @param tool choice(axe|hand) hand
			// @param note text
			// @param quick boolean
			""");
		assertEquals("{ \"radius\": number; \"tool\": \"axe\" | \"hand\"; \"note\": string; \"quick\": boolean; }", f.types(null));
		assertTrue(f.types(Map.of("radius", 1.0, "more", 1.0)).endsWith("; \"more\": any; }"));
		assertEquals("", ScriptFile.parse("b.ts", "tick()").types(Map.of("more", 1.0)), "without @param lines anything goes");
	}

	@Test
	void namesAScriptWithoutAHeader() {
		assertEquals("My script", ScriptFile.parse("my_script.js", "tick()").name());
	}

	@Test
	void valuesComeBackAsTheyWent() {
		Object value = List.of(true, 1.5, "ä \uD83D\uDE00", Map.of("a", List.of()), "x".repeat(10_000));
		Wire.Writer w = new Wire.Writer().value(value);
		assertEquals(value, Wire.read(ByteBuffer.wrap(w.array(), 0, w.size()).order(ByteOrder.LITTLE_ENDIAN)));
	}

	@Test
	void bundledScriptsHaveHeaders() throws IOException {
		for (String name : resource("scripts/index.txt").strip().split("\n")) {
			ScriptFile f = ScriptFile.parse(name, resource("scripts/" + name));
			assertTrue(f.library() || !f.description().isEmpty(), name);
			// A script gives back its last line, but not one inside of a block: that value is lost.
			assertFalse(Pattern.compile("(?m)^\\s+;\\(\\{").matcher(resource("scripts/" + name)).find(), name + " leaves its result in a block");
		}
	}

	/** Every name an error can have is in the docs, and no other. Those of JavaScript need no telling. */
	@Test
	void docsNameTheErrors() throws IOException {
		TreeSet<String> thrown = new TreeSet<>();
		try (var files = Files.walk(Path.of("src/main/java"))) {
			for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
				Matcher m = Pattern.compile("(?:new ScriptError\\(|retry\\(p, )\"(\\w+)\",").matcher(Files.readString(file));
				while (m.find()) if (!m.group(1).matches("(Type|Range)Error")) thrown.add(m.group(1));
			}
		}
		Matcher list = Pattern.compile("(?s)// Errors have a name to tell them apart: (.*?)\\.").matcher(resource("api.d.ts"));
		assertTrue(list.find());
		assertEquals(thrown, new TreeSet<>(List.of(list.group(1).replace("\n//", "").split(", "))));
	}

	/** Every function of the game is documented, and nothing else is. */
	@Test
	void docsMatchTheFunctions() throws IOException {
		TreeSet<String> documented = new TreeSet<>();
		Matcher object = Pattern.compile("(?ms)^declare const (\\w+): \\{\\n(.*?)^}").matcher(resource("api.d.ts"));
		while (object.find()) {
			Matcher function = Pattern.compile("(?m)^  (\\w+)(?:<\\w+>)?\\(").matcher(object.group(2));
			while (function.find()) documented.add(object.group(1) + "." + function.group(1));
		}
		TreeSet<String> there = new TreeSet<>();
		for (String path : Api.paths()) if (!path.startsWith("body.") && !path.contains("__")) there.add(path);
		// `java` is made by the engine from hidden functions.
		String java = Files.readString(Path.of("native/src/java.js"));
		Matcher member = Pattern.compile("(?m)^  (\\w+): ").matcher(java.substring(java.indexOf("const java = {")));
		while (member.find()) there.add("java." + member.group(1));
		assertEquals(there, documented);
	}
}
