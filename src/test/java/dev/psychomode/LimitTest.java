package dev.psychomode;

import dev.psychomode.api.Limit;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class LimitTest {
	@Test
	void givesSomeAtOnceAndThenOneAtATime() {
		Limit limit = new Limit(5, 3000);
		for (int i = 0; i < 5; i++) assertEquals(0, limit.take(1000));
		assertEquals(3000, limit.take(1000));
		assertEquals(1, limit.take(3999), "asking too early costs nothing");
		assertEquals(0, limit.take(4000));
		assertEquals(3000, limit.take(4000));
	}

	@Test
	void restingGivesNoMoreThanAtFirst() {
		Limit limit = new Limit(5, 3000);
		limit.take(-50_000);
		for (int i = 0; i < 5; i++) assertEquals(0, limit.take(1_000_000));
		assertNotEquals(0, limit.take(1_000_000));
	}

	/** The game's server counts 20 for each, takes 1 off in a tick, and throws out whoever comes to 200. */
	@Test
	void aScriptThatNeverStopsIsNotThrownOut() {
		Limit limit = new Limit(5, 3000);
		int count = 0, sent = 0, most = 0;
		for (int tick = 0; tick < 20 * 600; tick++) {
			if (count > 0) count--;
			while (limit.take(tick * 50L) == 0) {
				count += 20;
				sent++;
			}
			most = Math.max(most, count);
		}
		assertTrue(most <= 100, "it came to " + most);
		assertTrue(sent <= 205, sent + " in ten minutes");
	}
}
