package dev.psychomode.dev;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * How long the game's thread spends in the mod, by the parts where the game calls it: {@code CostMixin} and its siblings
 * time each one. Off until a script asks, through {@code psychomodeDev.cost}; dev/bench/cost.mjs does.
 */
public final class Cost {
	private Cost() {}

	public enum Part { BEFORE_TICK, AFTER_TICK, FRAME, OVERLAY, BLOCK }

	private static final int MOST = 1 << 20;
	private static final long[][] TIMES = new long[Part.values().length][];
	private static final int[] COUNT = new int[Part.values().length];
	private static final long[] BEGUN = new long[Part.values().length];
	/** Ticks until it starts, so that the script that asked has ended, and then those it goes on for. */
	private static int waiting = -1;
	private static int left = -1;
	private static String name;
	private static final Map<String, Object> DONE = new LinkedHashMap<>();

	static void measure(String what, int ticks) {
		for (int i = 0; i < TIMES.length; i++) if (TIMES[i] == null) TIMES[i] = new long[MOST];
		name = what;
		waiting = 20;
		left = ticks;
	}

	static Object done() {
		return Map.copyOf(DONE);
	}

	static void tick() {
		if (waiting > 0) {
			if (--waiting == 0) Arrays.fill(COUNT, 0);
			return;
		}
		if (waiting < 0 || --left > 0) return;
		waiting = -1;
		Map<String, Object> parts = new LinkedHashMap<>();
		for (Part p : Part.values()) parts.put(p.name().toLowerCase(), sum(Arrays.copyOf(TIMES[p.ordinal()], COUNT[p.ordinal()])));
		DONE.put(name, parts);
	}

	/** In microseconds. */
	private static Map<String, Object> sum(long[] times) {
		Arrays.sort(times);
		int n = times.length;
		if (n == 0) return Map.of("n", 0);
		return Map.of("n", n, "mean", Arrays.stream(times).average().orElse(0) / 1000, "median", times[n / 2] / 1000.0, "p99", times[(int) (n * 0.99)] / 1000.0,
			"worst", times[n - 1] / 1000.0, "second", times[Math.max(0, n - 2)] / 1000.0);
	}

	public static void begin(Part p) {
		if (waiting == 0) BEGUN[p.ordinal()] = System.nanoTime();
	}

	public static void end(Part p) {
		int i = p.ordinal();
		if (waiting == 0 && BEGUN[i] != 0 && COUNT[i] < MOST) TIMES[i][COUNT[i]++] = System.nanoTime() - BEGUN[i];
		BEGUN[i] = 0;
	}
}
