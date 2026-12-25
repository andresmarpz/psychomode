package dev.psychomode;

import dev.psychomode.agent.Edit;
import dev.psychomode.engine.ScriptError;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class EditTest {
	private static final String CODE = "const block = 'stone'\nfor (const at of row) {\n  if (world.is(at, block)) continue\n  await player.place(at, block)\n}\n";

	private static Map<String, String> change(String old, String with) {
		return Map.of("old", old, "new", with);
	}

	private static String error(Object edits) {
		return assertThrows(ScriptError.class, () -> Edit.apply(CODE, edits)).getMessage();
	}

	@Test
	void theTextThatIsThereOnceIsReplaced() {
		assertEquals(CODE.replace("'stone'", "'oak_planks'"), Edit.apply(CODE, change("const block = 'stone'", "const block = 'oak_planks'")));
	}

	@Test
	void severalAreAppliedOneAfterAnother() {
		String got = Edit.apply(CODE, List.of(change("'stone'", "'dirt'"), change("'dirt'", "'sand'")));
		assertEquals(CODE.replace("'stone'", "'sand'"), got);
	}

	@Test
	void textThatIsNotThereOrThereTwiceChangesNothing() {
		assertTrue(error(change("'gold'", "x")).contains("not in the code"));
		assertTrue(error(change("block", "x")).contains("3 times"));
		assertTrue(error(List.of(change("'stone'", "'dirt'"), change("'gold'", "x"))).startsWith("edit 2:"));
	}

	@Test
	void whatIsNoEditIsRefused() {
		for (Object wrong : new Object[] {List.of(), "stone", Map.of("old", "stone"), change("", "x"), Map.of("old", 1, "new", "x")}) {
			assertTrue(error(wrong).contains("edit"), () -> "" + wrong);
		}
	}

	@Test
	void aFileWithWindowsLineEndsKeepsThem() {
		assertEquals("a\r\nc\r\nd\r\n", Edit.apply("a\r\nb\r\n", change("b\n", "c\nd\n")));
	}
}
