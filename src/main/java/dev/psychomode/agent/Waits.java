package dev.psychomode.agent;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.function.BooleanSupplier;

/**
 * Calls that wait until something is so. All of it is for one thread, the one on which things change: a wait begins there
 * with a first look, so nothing can happen unseen before it. {@link #look} belongs after whatever may have changed
 * something. Knows nothing of the game, so that it can be tested.
 *
 * @param <T> what a call is told in the end
 */
public final class Waits<T> {
	/** Any thread may wait for {@link #told}. */
	public static final class Wait<T> {
		private final BooleanSupplier over;
		private final Callable<T> tell;
		public final CompletableFuture<T> told = new CompletableFuture<>();

		private Wait(BooleanSupplier over, Callable<T> tell) {
			this.over = over;
			this.tell = tell;
		}

		/** Whether it is done with, as an error in it is told too and ends nothing else. */
		private boolean ends(boolean now) {
			try {
				if (!now && !over.getAsBoolean()) return false;
				told.complete(tell.call());
			} catch (Exception | StackOverflowError | LinkageError e) {
				told.completeExceptionally(e);
			}
			return true;
		}
	}

	private final List<Wait<T>> open = new ArrayList<>();

	/** @param now to tell at once, whether it is over or not */
	public Wait<T> begin(boolean now, BooleanSupplier over, Callable<T> tell) {
		Wait<T> w = new Wait<>(over, tell);
		if (!w.ends(now)) open.add(w);
		return w;
	}

	public void look() {
		if (open.isEmpty()) return;
		for (Wait<T> w : List.copyOf(open)) if (w.ends(false)) open.remove(w);
	}

	/** Its time is up: it is told how things are now, unless it was told meanwhile. */
	public void giveUp(Wait<T> w) {
		if (open.remove(w)) w.ends(true);
	}
}
