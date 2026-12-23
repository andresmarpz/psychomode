package dev.psychomode.api;

/** So many at once, then one every so often. All scripts together have one, so starting again gives nobody more. */
public final class Limit {
	private final long every;
	private final long ahead;
	/** When all of them are free again. */
	private long full = Long.MIN_VALUE;

	public Limit(int atOnce, long everyMillis) {
		every = everyMillis;
		ahead = atOnce * everyMillis;
	}

	/** Takes one and gives 0, or gives the milliseconds until there is one, and takes nothing. */
	public long take(long now) {
		long next = Math.max(full, now) + every;
		if (next - now > ahead) return next - now - ahead;
		full = next;
		return 0;
	}
}
