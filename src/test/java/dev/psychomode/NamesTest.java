package dev.psychomode;

import dev.psychomode.act.Names;
import org.junit.jupiter.api.Test;

import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;

class NamesTest {
	private static String hint(String wrong) {
		return Names.hint(wrong, Stream.of("oak_log", "oak_planks", "birch_planks", "diamond", "diamond_ore", "potato", "dirt", "zombie", "tnt", "mymod:ruby"));
	}

	@Test
	void namesWithAFewWrongLetters() {
		assertEquals("; did you mean \"oak_log\"?", hint("oak_logg"));
		assertEquals("; did you mean \"diamond\"?", hint("dimond"));
		assertEquals("; did you mean \"diamond\"?", hint("daimond"));
		assertEquals("; did you mean \"dirt\"?", hint("dirrt"));
		assertEquals("; did you mean \"zombie\"?", hint("zombi"));
		assertEquals("; did you mean \"mymod:ruby\"?", hint("mymod:rubi"));
	}

	@Test
	void aPartOfAName() {
		assertEquals("; did you mean \"oak_planks\" or \"birch_planks\"?", hint("planks"));
	}

	@Test
	void nothingIsLikeIt() {
		assertEquals("", hint("somewhere"));
		assertEquals("", hint(""));
		assertEquals("", hint("x"));
	}
}
