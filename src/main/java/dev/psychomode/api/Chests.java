package dev.psychomode.api;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Predicate;
import java.util.function.ToIntFunction;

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

	/**
	 * Notes what is in a chest, as {@code noteChest} in {@code lib.ts} does; not in an area to keep out of.
	 *
	 * @param at    {@code x}, {@code y} and {@code z}; of a double chest the half that is not the right one
	 * @param other the other half, or null
	 * @param stack how many of an item go in one slot, by its id
	 * @param items the stacks, as scripts get them
	 */
	public static void note(Memory memory, String dimension, Map<String, Object> at, Map<String, Object> other, String block, int size, List<Map<String, Object>> items, ToIntFunction<String> stack, long time) {
		if (keptOut(memory, dimension, at) || other != null && keptOut(memory, dimension, other)) return;
		Map<String, Object> counts = new LinkedHashMap<>(), odd = new LinkedHashMap<>();
		Map<String, Integer> slots = new LinkedHashMap<>();
		for (Map<String, Object> i : items) {
			String kind = kind(i);
			counts.merge(kind, whole(i.get("count")), (a, b) -> (int) a + (int) b);
			slots.merge(kind, 1, Integer::sum);
		}
		slots.forEach((kind, n) -> {
			int each = Math.max(1, stack.applyAsInt(kind.split(" ")[0]));
			if (n > Math.ceilDiv((int) counts.get(kind), each)) odd.put(kind, n);
		});
		Map<String, Object> chest = Args.map("x", at.get("x"), "y", at.get("y"), "z", at.get("z"), "block", block, "size", size, "used", items.size(), "items", counts, "seen", time);
		if (!odd.isEmpty()) chest.put("odd", odd);
		memory.set(KEY + dimension + " " + at.get("x") + " " + at.get("y") + " " + at.get("z"), chest);
	}

	/** What a stack counts as, the same as {@code kind} in {@code lib.ts}; {@code kinds.json} of the tests holds both to it. */
	public static String kind(Map<?, ?> item) {
		List<String> parts = new ArrayList<>();
		parts.add((String) Objects.requireNonNull(item.get("id"), "an item without an id"));
		if (item.get("name") instanceof String name && !name.isEmpty()) parts.add("\"" + name + "\"");
		if (item.get("potion") instanceof String potion && !potion.isEmpty()) parts.add(potion);
		if (item.get("contents") instanceof List<?> l && !l.isEmpty()) {
			parts.add("with " + String.join(", ", l.stream().map(c -> whole(((Map<?, ?>) c).get("count")) + " " + kind((Map<?, ?>) c)).sorted().toList()));
		}
		if (item.get("enchantments") instanceof Map<?, ?> m) m.entrySet().stream().map(e -> e.getKey() + " " + whole(e.getValue())).sorted().forEach(parts::add);
		return String.join(" ", parts);
	}

	private static int whole(Object n) {
		return ((Number) n).intValue();
	}

	private static double time(Map<?, ?> chest) {
		return chest.get("seen") instanceof Number n ? n.doubleValue() : 0;
	}

	/** Whether a place is in an area to keep out of. */
	static boolean keptOut(Memory memory, String dimension, Map<String, Object> at) {
		return keepOut(memory).stream().anyMatch(a -> isIn(a, dimension, at));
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
