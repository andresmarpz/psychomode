package dev.psychomode.agent;

import dev.psychomode.engine.ScriptError;

import java.util.List;
import java.util.Map;

/**
 * Changes to code that an agent names by the text that is there, so that it sends the lines that change and not all of
 * the script again. Knows nothing of the game, so that it can be tested.
 */
public final class Edit {
	private Edit() {}

	private static final int MOST = 50;

	/**
	 * Applies them one after another, and all or none.
	 *
	 * @param edits {@code { old, new }}, or a list of those, as JSON gives it
	 */
	public static String apply(String code, Object edits) {
		List<?> all = edits instanceof List<?> l ? l : List.of(edits);
		if (all.isEmpty() || all.size() > MOST) throw new ScriptError("TypeError", "edit takes 1 to " + MOST + " changes of { old, new }");
		boolean windows = code.contains("\r\n");
		for (int i = 0; i < all.size(); i++) {
			if (!(all.get(i) instanceof Map<?, ?> e && e.get("old") instanceof String old && e.get("new") instanceof String with) || old.isEmpty()) {
				throw new ScriptError("TypeError", "each edit is { old, new }, both texts, old not empty");
			}
			if (windows) {
				old = old.replace("\r\n", "\n").replace("\n", "\r\n");
				with = with.replace("\r\n", "\n").replace("\n", "\r\n");
			}
			int at = code.indexOf(old);
			String which = "edit " + (i + 1) + ": ";
			if (at < 0) throw new ScriptError("NotFound", which + "this is not in the code, not even spaces may differ: " + first(old) + ". Nothing was changed; docs with script gives the code.");
			int times = 1;
			for (int next = code.indexOf(old, at + 1); next >= 0; next = code.indexOf(old, next + 1)) times++;
			if (times > 1) throw new ScriptError("Ambiguous", which + "this is in the code " + times + " times: " + first(old) + ". Nothing was changed; give more of the lines around it.");
			code = code.substring(0, at) + with + code.substring(at + old.length());
		}
		return code;
	}

	private static String first(String text) {
		String line = text.strip().lines().findFirst().orElse("");
		return '"' + (line.length() > 80 ? line.substring(0, 80) + "…" : line) + '"';
	}
}
