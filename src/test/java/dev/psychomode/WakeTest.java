package dev.psychomode;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.psychomode.agent.Wake;
import dev.psychomode.agent.Wake.Kind;
import org.junit.jupiter.api.Test;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WakeTest {
	private static final Set<Kind> ALL = EnumSet.allOf(Kind.class);

	private long now = 1_000_000;
	private Wake wake = new Wake(() -> now);
	private final Map<String, String> cursors = new HashMap<>();

	/** What a watch gets when it asks again from where it is, or null. */
	private JsonArray ask(String watch, Set<Kind> kinds) {
		JsonObject got = wake.take(watch, kinds, cursors.get(watch));
		cursors.put(watch, got.get("cursor").getAsString());
		return got.has("event") ? got.getAsJsonObject("event").getAsJsonObject("data").getAsJsonArray("events") : null;
	}

	private JsonArray ask(String watch) {
		return ask(watch, ALL);
	}

	private void later(double seconds) {
		now += (long) (seconds * 1000);
	}

	private static String text(JsonArray events, int i) {
		return events.get(i).getAsJsonObject().get("text").getAsString();
	}

	@Test
	void tellsOnceWhatNobodyLearnedOf() {
		assertNull(ask("a"));
		wake.happened(Kind.FAILED, "gather", "no way", "run 1");
		wake.happened(Kind.FAILED, "wall", "no blocks", "run 2");
		assertNull(ask("a"), "an agent may still learn of it");
		wake.known("run 1");
		later(5);
		JsonArray got = ask("a");
		assertEquals(1, got.size());
		assertEquals("no blocks", text(got, 0));
		later(60);
		assertNull(ask("a"));
	}

	@Test
	void oneHappeningGoesToOneWatch() {
		ask("a");
		ask("b");
		ask("deaths", EnumSet.of(Kind.DEATH));
		wake.happened(Kind.FAILED, "gather", "no way", 1);
		later(5);
		assertNull(ask("deaths", EnumSet.of(Kind.DEATH)));
		assertNull(ask("b"), "a was there first");
		assertEquals(1, ask("a").size());
		assertNull(ask("a"));
		for (int i = 0; i < 5; i++) {
			later(10);
			assertNull(ask("b"));
		}
	}

	@Test
	void anotherWatchGetsWhatTheFirstDidNotReceive() {
		ask("a");
		ask("b");
		wake.happened(Kind.FAILED, "gather", "no way", 1);
		later(5);
		assertEquals(1, ask("a").size());
		for (int i = 0; i < 4; i++) {
			later(9);
			if (ask("b") != null) return;
		}
		throw new AssertionError("a is gone and b got nothing");
	}

	@Test
	void theSameFailureAgainIsOneEventUntilSomethingChanges() {
		ask("a");
		for (int i = 0; i < 100; i++) wake.happened(Kind.FAILED, "gather", "no way", i);
		later(5);
		JsonArray got = ask("a");
		assertEquals(1, got.size());
		assertEquals(100, got.get(0).getAsJsonObject().get("times").getAsInt());
		later(100);
		wake.happened(Kind.FAILED, "gather", "no way", 101);
		later(5);
		assertNull(ask("a"));
		wake.happened(Kind.FAILED, "gather", "no way", 102, true);
		later(5);
		assertEquals(1, ask("a").size(), "a long run is worth it");
		later(60);
		wake.well("gather");
		wake.happened(Kind.FAILED, "gather", "no way", 103);
		later(5);
		assertEquals(1, ask("a").size());
	}

	@Test
	void aFailureThatAnAgentKnewOfDoesNotHideTheNext() {
		ask("a");
		wake.happened(Kind.FAILED, "gather", "no way", 1);
		wake.known(1);
		later(600);
		ask("a");
		wake.happened(Kind.FAILED, "gather", "no way", 2);
		later(5);
		assertEquals(1, ask("a").size());
	}

	@Test
	void neverMoreThanAFew() {
		ask("a");
		int messages = 0, told = 0, minute = 0;
		for (int s = 0; s < 3600; s++) {
			if (s % 60 == 0) minute = 0;
			wake.happened(Kind.FAILED, "gather", "error " + s, s);
			later(1);
			JsonObject got = wake.take("a", ALL, cursors.get("a"));
			cursors.put("a", got.get("cursor").getAsString());
			if (!got.has("event")) continue;
			messages++;
			assertTrue(++minute <= 3);
			JsonObject data = got.getAsJsonObject("event").getAsJsonObject("data");
			told += data.getAsJsonArray("events").size();
			if (data.has("left_out")) told += data.getAsJsonObject("left_out").get("failed").getAsInt();
		}
		assertEquals(15, messages, "five of the twenty are for questions and deaths");
		assertTrue(told > 20);
		wake.happened(Kind.DEATH, null, "died at 1 2 3", "death");
		later(5);
		JsonArray got = ask("a");
		assertEquals("died at 1 2 3", text(got, got.size() - 1), "a death gets through all the same");
	}

	@Test
	void aQuestionKeepsItsPlaceAmongMany() {
		ask("a");
		wake.happened(Kind.QUESTION, "gather", "where to?", "question 1");
		for (int i = 0; i < 50; i++) wake.happened(Kind.FAILED, "s" + i, "no", i);
		later(5);
		JsonObject data = wake.take("a", ALL, cursors.get("a")).getAsJsonObject("event").getAsJsonObject("data");
		assertEquals(20, data.getAsJsonArray("events").size());
		assertEquals("where to?", text(data.getAsJsonArray("events"), 0));
		assertEquals(31, data.getAsJsonObject("left_out").get("failed").getAsInt());
	}

	@Test
	void aWatchThatComesBackGetsWhatItMissed() {
		ask("a");
		String cursor = cursors.get("a");
		wake.happened(Kind.DEATH, null, "died", 1);
		later(120);
		cursors.put("later", cursor);
		assertEquals(1, ask("later").size());
		assertNull(ask("from now"));
	}

	@Test
	void afterARestartOfTheGameAllIsNew() {
		ask("a");
		later(1);
		wake = new Wake(() -> now);
		wake.happened(Kind.FAILED, "gather", "no way", 1);
		later(5);
		JsonObject got = wake.take("a", ALL, cursors.get("a"));
		assertTrue(got.has("event"));
		assertNotEquals(cursors.get("a"), got.get("cursor").getAsString());
		assertTrue(wake.take("b", ALL, "").get("cursor").getAsString().endsWith(":0"));
		assertFalse(wake.take("c", ALL, "damaged:x").has("event"));
	}
}
