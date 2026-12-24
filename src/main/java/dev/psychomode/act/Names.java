package dev.psychomode.act;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/** What somebody may have meant by a name that there is not. Knows nothing of the game. */
public final class Names {
	private Names() {}

	private static final int MOST = 3;

	private record Near(String name, int far) {}

	/** Gives {@code ; did you mean "oak_log"?}, to go after the error, or nothing when no name is like it. */
	public static String hint(String wrong, Stream<String> all) {
		int limit = Math.max(1, Math.min(3, wrong.length() / 3));
		List<Near> near = new ArrayList<>();
		all.forEach(name -> {
			int far = distance(wrong, name, limit);
			// "plank" is meant to be "oak_planks", which many letters are missing to.
			boolean part = wrong.length() > 2 && name.contains(wrong);
			if (far <= limit || part) near.add(new Near(name, Math.min(far, limit + 1)));
		});
		if (near.isEmpty()) return "";
		near.sort(Comparator.comparingInt(Near::far).thenComparingInt(n -> n.name.length()).thenComparing(Near::name));
		return "; did you mean " + String.join(" or ", near.stream().limit(MOST).map(n -> "\"" + n.name + "\"").toList()) + "?";
	}

	/** How many letters have to be changed, added, left out or swapped with the next; above the limit any number above it. */
	private static int distance(String a, String b, int limit) {
		if (Math.abs(a.length() - b.length()) > limit) return limit + 1;
		int[] before = null, last = new int[b.length() + 1];
		for (int j = 0; j <= b.length(); j++) last[j] = j;
		for (int i = 1; i <= a.length(); i++) {
			int[] now = new int[b.length() + 1];
			now[0] = i;
			for (int j = 1; j <= b.length(); j++) {
				char u = a.charAt(i - 1), v = b.charAt(j - 1);
				now[j] = Math.min(Math.min(now[j - 1], last[j]) + 1, last[j - 1] + (u == v ? 0 : 1));
				if (i > 1 && j > 1 && u == b.charAt(j - 2) && v == a.charAt(i - 2)) now[j] = Math.min(now[j], before[j - 2] + 1);
			}
			before = last;
			last = now;
		}
		return last[b.length()];
	}
}
