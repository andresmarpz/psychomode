package dev.psychomode.api;

import dev.psychomode.engine.ScriptError;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Places of a world by name, such as "home". The areas that the player marked have names too, and share them: a name
 * never means two things. Knows nothing of the game.
 */
public final class Places {
	public static final int MOST = 200;
	private static final int LETTERS = 40;
	private static final String KEY = "place ";

	/** What an area can be for, beside "keep out". */
	private static final List<String> USES = List.of("storage", "gather", "farm", "build", "trade");

	private final Memory memory;

	public Places(Memory memory) {
		this.memory = memory;
	}

	private static String key(String name) {
		return KEY + name.strip().toLowerCase(Locale.ROOT);
	}

	/** @param time in seconds, as everything in the memory has it */
	public Map<String, Object> set(String name, String dimension, int x, int y, int z, long time) {
		String clean = name.strip();
		if (clean.isEmpty() || clean.codePointCount(0, clean.length()) > LETTERS) throw new ScriptError("TypeError", "the name of a place has 1 to " + LETTERS + " letters");
		// Agents read names, and a line of its own could look like something else to them.
		if (clean.codePoints().anyMatch(c -> Character.isISOControl(c) || Character.getType(c) == Character.FORMAT || c == 0x2028 || c == 0x2029)) {
			throw new ScriptError("TypeError", "the name of a place is one line of plain letters");
		}
		// Where a script takes a place, it takes "10 64 -20" as well.
		if (clean.codePoints().noneMatch(Character::isLetter)) throw new ScriptError("TypeError", "the name of a place needs a letter in it, or it looks like a position");
		if (area(clean) != null) throw new ScriptError("\"" + clean + "\" is the name of an area already");
		if (memory.get(key(clean), null) == null && own().size() >= MOST) throw new ScriptError("Full", "there are " + MOST + " places in this world already; forget one first");
		Map<String, Object> place = Args.map("name", clean, "dimension", dimension, "x", x, "y", y, "z", z, "time", time);
		memory.set(key(clean), place);
		return place;
	}

	/** The place or area of that name, or null. */
	public Map<?, ?> get(String name) {
		return isPlace(memory.get(key(name), null)) ? (Map<?, ?>) memory.get(key(name), null) : area(name);
	}

	/** Places and areas, by name. */
	public List<Map<?, ?>> list() {
		List<Map<?, ?>> all = new ArrayList<>(own());
		for (Map<?, ?> a : areas()) all.add(asPlace(a));
		all.sort(Comparator.comparing(p -> String.valueOf(p.get("name")).toLowerCase(Locale.ROOT)));
		return all;
	}

	/** Gives whether there was one. */
	public boolean forget(String name) {
		if (memory.get(key(name), null) == null) {
			if (area(name) != null) throw new ScriptError("\"" + name.strip() + "\" is an area: remove it with the script Areas");
			return false;
		}
		memory.set(key(name), null);
		return true;
	}

	/** Whether a block is in an area for this use, and in none to keep out of. */
	public boolean allows(String use, String dimension, int x, int y, int z) {
		if (!USES.contains(use)) throw new ScriptError("TypeError", "\"" + use + "\" is no use of an area; ask for one of " + String.join(", ", USES));
		boolean allowed = false;
		if (memory.get("areas", null) instanceof List<?> l) {
			for (Object o : l) {
				if (!(o instanceof Map<?, ?> a) || !dimension.equals(a.get("dimension"))) continue;
				var from = Args.point(a.get("from"));
				var to = Args.point(a.get("to"));
				if (from == null || to == null || x < from.x || x > to.x || y < from.y || y > to.y || z < from.z || z > to.z) continue;
				if ("keep out".equals(a.get("use"))) return false;
				allowed |= use.equals(a.get("use"));
			}
		}
		return allowed;
	}

	/** Scripts can write anything under any key. */
	private static boolean isPlace(Object v) {
		return v instanceof Map<?, ?> m && m.get("name") instanceof String && m.get("dimension") instanceof String && Args.point(m) != null;
	}

	private List<Map<?, ?>> own() {
		List<Map<?, ?>> own = new ArrayList<>();
		memory.all().forEach((k, v) -> {
			if (k.startsWith(KEY) && isPlace(v)) own.add((Map<?, ?>) v);
		});
		return own;
	}

	/** The areas as the script Areas keeps them; what is not one, as a script may write anything, is left out. */
	private List<Map<?, ?>> areas() {
		List<Map<?, ?>> all = new ArrayList<>();
		if (memory.get("areas", null) instanceof List<?> l) {
			for (Object o : l) if (o instanceof Map<?, ?> m && m.get("name") instanceof String && Args.point(m.get("from")) != null && Args.point(m.get("to")) != null) all.add(m);
		}
		return all;
	}

	private Map<?, ?> area(String name) {
		for (Map<?, ?> a : areas()) if (((String) a.get("name")).strip().equalsIgnoreCase(name.strip())) return asPlace(a);
		return null;
	}

	/** With the middle of its floor as where it is. */
	private static Map<String, Object> asPlace(Map<?, ?> a) {
		var from = Args.point(a.get("from"));
		var to = Args.point(a.get("to"));
		return Args.map("name", a.get("name"), "dimension", a.get("dimension"), "x", (int) Math.floor((from.x + to.x) / 2), "y", (int) Math.floor(from.y),
			"z", (int) Math.floor((from.z + to.z) / 2), "use", a.get("use"), "from", a.get("from"), "to", a.get("to"));
	}
}
