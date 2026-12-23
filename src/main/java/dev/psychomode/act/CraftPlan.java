package dev.psychomode.act;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * Finds the steps to make things from what there is, through as many recipes as it takes. What can't be made is traced
 * back to what it is made of, so {@link #missing} has what to get and not only what was asked for. Knows items by their
 * names only.
 */
public final class CraftPlan {
	/** So many of any of these items. */
	public record Need(Collection<String> any, int count) {}

	/**
	 * @param at     the block it is made at; null in the inventory
	 * @param ticks  how long a furnace takes for it
	 * @param scraps whether it takes a tool or armour apart, which nobody does to get material
	 */
	public record Recipe(String id, int count, String at, int ticks, boolean scraps, List<Need> needs) {}

	/** Making {@code count} of an item, out of what {@code uses} says. */
	public record Step(Recipe recipe, int count, Map<String, Integer> uses) {}

	/** Looking at more than this many recipes means there are too many ways; the first is good enough then. */
	private static final int BUDGET = 20_000;

	private final Function<String, List<Recipe>> book;
	private final Map<String, List<Recipe>> known = new HashMap<>();
	private final Set<String> within = new HashSet<>();
	private int looked;

	private Map<String, Integer> have;
	private Map<String, Integer> missing = new LinkedHashMap<>();
	private List<Step> steps = new ArrayList<>();

	/**
	 * @param book the recipes for an item
	 * @param at   the blocks it may use; those named first are preferred
	 */
	public CraftPlan(Function<String, List<Recipe>> book, List<String> at, Map<String, Integer> have) {
		this.have = new HashMap<>(have);
		Comparator<Recipe> simple = Comparator.<Recipe>comparingInt(r -> r.at == null ? -1 : at.indexOf(r.at)).thenComparingInt(r -> r.needs.size());
		this.book = id -> book.apply(id).stream().filter(r -> (r.at == null || at.contains(r.at)) && !r.needs.isEmpty()).sorted(simple).toList();
	}

	/** Adds the steps for so many of an item to those before. */
	public CraftPlan make(String id, int count) {
		reach(id);
		need(id, count, Set.of());
		return this;
	}

	/** In the order to do them; each item only once in a row. */
	public List<Step> steps() {
		List<Step> out = new ArrayList<>();
		for (Step s : steps) {
			Step last = out.isEmpty() ? null : out.getLast();
			if (last == null || !last.recipe.equals(s.recipe)) {
				out.add(s);
				continue;
			}
			Map<String, Integer> uses = new LinkedHashMap<>(last.uses);
			s.uses.forEach((k, n) -> uses.merge(k, n, Integer::sum));
			out.set(out.size() - 1, new Step(s.recipe, last.count + s.count, uses));
		}
		return out;
	}

	public Map<String, Integer> missing() {
		return missing;
	}

	/** What is there when all steps are done. */
	public Map<String, Integer> left() {
		have.values().removeIf(n -> n <= 0);
		return have;
	}

	private List<Recipe> recipes(String id) {
		return known.computeIfAbsent(id, book);
	}

	/** Finds all that can be made of what is there, not looking at how much. */
	private void reach(String target) {
		Set<String> all = new LinkedHashSet<>(List.of(target));
		List<String> queue = new ArrayList<>(all);
		for (int i = 0; i < queue.size(); i++) {
			for (Recipe r : recipes(queue.get(i))) for (Need n : r.needs) for (String o : n.any) if (all.add(o)) queue.add(o);
		}
		for (String id : all) if (have.getOrDefault(id, 0) > 0) within.add(id);
		for (boolean more = true; more; ) {
			more = false;
			for (String id : all) {
				if (!within.contains(id) && recipes(id).stream().anyMatch(this::within)) more |= within.add(id);
			}
		}
	}

	private boolean within(Recipe r) {
		return r.needs.stream().allMatch(n -> n.any.stream().anyMatch(within::contains));
	}

	private void need(String id, int count, Set<String> making) {
		int there = Math.min(count, have.getOrDefault(id, 0));
		if (there > 0) have.merge(id, -there, Integer::sum);
		int left = count - there;
		if (left == 0) return;
		Set<String> now = new HashSet<>(making);
		now.add(id);
		if (within.contains(id)) {
			for (Recipe r : recipes(id)) {
				if (left == 0) return;
				if (within(r)) left -= most(left, n -> use(r, n, now));
			}
			if (left == 0) return;
		}
		Recipe usual = usual(id, now);
		if (usual == null) missing.merge(id, left, Integer::sum);
		else use(usual, left, now);
	}

	private interface Attempt {
		void run(int count);
	}

	/** Does as many as go without anything missing, and returns how many those are. */
	private int most(int count, Attempt attempt) {
		if (goes(count, attempt)) return count;
		int low = 0, high = count;
		while (high - low > 1 && looked < BUDGET) {
			int middle = (low + high) / 2;
			Map<String, Integer> had = have;
			List<Step> did = steps;
			if (goes(middle, attempt)) {
				low = middle;
				have = had;
				steps = did;
			} else {
				high = middle;
			}
		}
		return low > 0 && goes(low, attempt) ? low : 0;
	}

	private boolean goes(int count, Attempt attempt) {
		if (looked >= BUDGET) return false;
		Map<String, Integer> had = have, lacked = missing;
		List<Step> did = steps;
		have = new HashMap<>(had);
		steps = new ArrayList<>(did);
		missing = new LinkedHashMap<>();
		attempt.run(count);
		boolean good = missing.isEmpty();
		missing = lacked;
		if (good) return true;
		have = had;
		steps = did;
		return false;
	}

	/** Makes at least so many by a recipe. */
	private void use(Recipe r, int count, Set<String> making) {
		looked++;
		int sets = (count + r.count - 1) / r.count;
		Map<String, Integer> uses = new LinkedHashMap<>();
		for (Need n : r.needs) {
			int left = n.count * sets;
			for (String o : n.any) {
				int there = Math.min(left, have.getOrDefault(o, 0));
				if (there <= 0) continue;
				have.merge(o, -there, Integer::sum);
				uses.merge(o, there, Integer::sum);
				left -= there;
			}
			String usual = null;
			for (String o : n.any) {
				if (making.contains(o)) continue;
				if (usual == null) usual = o;
				if (left == 0 || !within.contains(o)) continue;
				int made = most(left, k -> need(o, k, making));
				if (made > 0) uses.merge(o, made, Integer::sum);
				left -= made;
			}
			if (left == 0) continue;
			if (usual == null) usual = n.any.iterator().next();
			uses.merge(usual, left, Integer::sum);
			if (making.contains(usual)) missing.merge(usual, left, Integer::sum);
			else need(usual, left, making);
		}
		steps.add(new Step(r, sets * r.count, uses));
		have.merge(r.id, sets * r.count - count, Integer::sum);
	}

	/** How an item is normally made; null when it is found, or only comes out of a block it was packed into. */
	private Recipe usual(String id, Set<String> making) {
		for (Recipe r : recipes(id)) {
			if (r.scraps) continue;
			if (r.needs.stream().allMatch(n -> n.any.stream().anyMatch(o -> !making.contains(o) && recipes(o).stream().noneMatch(back -> of(back, id))))) return r;
		}
		return null;
	}

	private static boolean of(Recipe r, String id) {
		return r.needs.stream().anyMatch(n -> n.any.contains(id));
	}
}
