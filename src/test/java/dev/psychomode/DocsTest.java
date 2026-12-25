package dev.psychomode;

import dev.psychomode.agent.Docs;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class DocsTest {
	private static final String API = "// Everything.\n\ndeclare function tick(): void\n";

	private static String docs(String search) {
		Map<String, String> libraries = new LinkedHashMap<>();
		libraries.put("lib.ts", "// @library\n\n/** Collects blocks. */\nexport async function gather(name: string) {\n}\n");
		libraries.put("mine.ts", "// @library\nexport const greeting = 'hello'\n");
		return Docs.of(API, libraries, Set.of("lib.ts"), search);
	}

	@Test
	void whatComesWithTheModIsOnlyNamed() {
		String all = docs(null);
		assertTrue(all.startsWith(API) && all.contains("greeting") && all.contains("lib.ts"), all);
		assertFalse(all.contains("gather"), all);
	}

	@Test
	void aSearchFindsItAndSaysWhereItIsFrom() {
		String found = docs("Gather");
		assertTrue(found.contains("from './lib.ts'") && found.contains("Collects blocks") && found.contains("function gather"), found);
		assertFalse(found.contains("greeting"), found);
	}

	@Test
	void aSearchThatFindsNothingSaysSo() {
		assertTrue(docs("elephant").startsWith("Nothing about"));
	}
}
