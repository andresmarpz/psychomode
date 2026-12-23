package dev.psychomode.api;

import dev.psychomode.engine.ScriptError;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** What did not work at which place, so that a job tries that last. For a day. Knows nothing of the game. */
public final class Failures {
	private Failures() {}

	public static final int MOST = 500;
	/** In seconds, as all times in the memory. */
	private static final long DAY = 24 * 60 * 60;
	private static final int LETTERS = 40, REASON = 200;
	static final String KEY = "failed ";

	private static String key(String dimension, int x, int y, int z, String what) {
		if (what.isBlank() || what.length() > LETTERS || what.chars().anyMatch(Character::isISOControl)) throw new ScriptError("TypeError", "what was tried has 1 to " + LETTERS + " letters, such as \"open\"");
		return KEY + dimension + " " + x + " " + y + " " + z + " " + what.strip();
	}

	public static Map<?, ?> note(Memory memory, String dimension, int x, int y, int z, String what, String why, long now) {
		String key = key(dimension, x, y, z, what);
		Map<?, ?> before = ask(memory, dimension, x, y, z, what, now);
		if (before == null) makeRoom(memory, key, now);
		int times = before != null && before.get("times") instanceof Number n ? n.intValue() + 1 : 1;
		Map<String, Object> failure = Args.map("why", why.length() > REASON ? why.substring(0, REASON) : why, "time", now, "times", times);
		memory.set(key, failure);
		return failure;
	}

	/** What is known of it, or null when nothing is, or nothing of today. */
	public static Map<?, ?> ask(Memory memory, String dimension, int x, int y, int z, String what, long now) {
		return memory.get(key(dimension, x, y, z, what), null) instanceof Map<?, ?> m && !isOld(m, now) ? m : null;
	}

	public static void forget(Memory memory, String dimension, int x, int y, int z, String what) {
		memory.set(key(dimension, x, y, z, what), null);
	}

	/** One of the future is old too: the clock of the computer was set back, and it would stay for who knows how long. */
	private static boolean isOld(Map<?, ?> failure, long now) {
		return !(failure.get("time") instanceof Number n) || now - n.longValue() > DAY || n.longValue() > now + DAY;
	}

	private static void makeRoom(Memory memory, String except, long now) {
		List<String> left = new ArrayList<>();
		for (var e : List.copyOf(memory.all().entrySet())) {
			if (!e.getKey().startsWith(KEY) || e.getKey().equals(except)) continue;
			if (e.getValue() instanceof Map<?, ?> m && !isOld(m, now)) left.add(e.getKey());
			else memory.set(e.getKey(), null);
		}
		if (left.size() < MOST) return;
		left.sort(Comparator.comparingDouble(memory::seen));
		for (String k : left.subList(0, left.size() - MOST + 1)) memory.set(k, null);
	}
}