package dev.psychomode.api;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** What was seen in chests, as the memory of the world has it. Knows nothing of the game. */
public final class Chests {
	private Chests() {}

	private static final String KEY = "chest ";
	/** Slots of a chest that is not a double one. */
	private static final int SINGLE = 27;

	/**
	 * The chests that hold something the filter takes, those seen last first. One in an area to keep out of is left out,
	 * by the areas as they are now, and so is one that a script was stopped at while it moved things.
	 *
	 * @param item takes an item's id; null for all chests
	 */
	public static List<Map<String, Object>> seen(Memory memory, Predicate<String> item) {
		List<Map<?, ?>> out = keepOut(memory);
		List<Map<String, Object>> all = new ArrayList<>();
		memory.all().forEach((key, v) -> {
			// chest <dimension> <x> <y> <z>
			String[] parts = key.split(" ");
			if (!key.startsWith(KEY) || parts.length != 5 || !(v instanceof Map<?, ?> c) || Args.point(c) == null) return;
			if (!(c.get("items") instanceof Map<?, ?> items) || time(c) <= 0) return;
			if (out.stream().anyMatch(a -> isIn(a, parts[1], c))) return;
			// What a stack is called begins with its id: "enchanted_book mending 1".
			if (item != null && items.keySet().stream().noneMatch(k -> item.test(k.toString().split(" ")[0]))) return;
			Map<String, Object> chest = new LinkedHashMap<>();
			c.forEach((k, value) -> chest.put(k.toString(), value));
			chest.put("dimension", parts[1]);
			all.add(chest);
		});
		all.sort(Comparator.comparingDouble(Chests::time).reversed());
		return all;
	}

	private static double time(Map<?, ?> chest) {
		return chest.get("seen") instanceof Number n ? n.doubleValue() : 0;
	}

	private static List<Map<?, ?>> keepOut(Memory memory) {
		List<Map<?, ?>> out = new ArrayList<>();
		if (memory.get("areas", null) instanceof List<?> l) {
			for (Object o : l) if (o instanceof Map<?, ?> m && "keep out".equals(m.get("use")) && Args.point(m.get("from")) != null && Args.point(m.get("to")) != null) out.add(m);
		}
		return out;
	}

	private static boolean isIn(Map<?, ?> area, String dimension, Map<?, ?> chest) {
		var from = Args.point(area.get("from"));
		var to = Args.point(area.get("to"));
		var at = Args.point(chest);
		// Only one half of a double chest is noted, and not to which side the other is, which may be the one inside.
		int more = chest.get("size") instanceof Number n && n.intValue() > SINGLE ? 1 : 0;
		return dimension.equals(area.get("dimension")) && at.x >= from.x - more && at.x <= to.x + more && at.y >= from.y && at.y <= to.y && at.z >= from.z - more && at.z <= to.z + more;
	}
}
