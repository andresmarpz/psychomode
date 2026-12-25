package dev.psychomode.act;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.function.Predicate;

/**
 * Whose turn it is. One script holds the character at a time: by taking it, or for as long as an action of its runs. A
 * script with a higher priority interrupts one with a lower: that one stands still until the character is back. Scripts
 * that wait for one another have one root, and hold it together. Knows nothing of the game, so that it can be tested.
 *
 * @param <R> a script that runs
 * @param <A> an action
 */
public abstract class Turns<R, A> {
	private final class Hold {
		final R root;
		/** Each time it was taken and is not free again; empty when only actions hold it. */
		final List<Taking<R>> taken = new ArrayList<>();
		final List<A> actions = new ArrayList<>();

		Hold(R run) {
			this.root = root(run);
		}

		boolean done() {
			return taken.isEmpty() && actions.isEmpty();
		}

		int priority() {
			int most = 0;
			for (Taking<R> t : taken) most = Math.max(most, t.priority);
			return most;
		}

		boolean by(R other) {
			return root == root(other);
		}
	}

	private record Taking<R>(R run, int priority, long call) {}

	/** An action that says which call of a script it is, for the one whose place it takes. */
	interface Named {
		String called();
	}

	private Hold holder;
	private final Deque<Hold> interrupted = new ArrayDeque<>();
	private final List<Taking<R>> taking = new ArrayList<>();
	private final List<A> waiting = new ArrayList<>();

	protected abstract R root(R run);

	protected abstract R run(A action);

	protected abstract long call(A action);

	/** The parts of the body it needs, as bits; two actions run together only when they share none. */
	protected abstract int uses(A action);

	/** A script and those it waits for stand still, or go on. */
	protected abstract void still(R root, boolean still);

	protected abstract void resolve(long call, Object result);

	protected abstract void begun(A action);

	protected abstract void ended(A action);

	/** The holder changes: nothing it did to the body may stay. */
	protected abstract void letGo();

	/** The root of the scripts that hold it, or null. */
	public final R holder() {
		return holder == null ? null : holder.root;
	}

	/** What the holder does right now. */
	public final List<A> actions() {
		return holder == null ? List.of() : List.copyOf(holder.actions);
	}

	public final boolean runs(A action) {
		return holder != null && holder.actions.contains(action);
	}

	public final Object take(R run, int priority, long call) {
		Taking<R> t = new Taking<>(run, priority, call);
		if (holder == null || !holder.by(run) && priority > holder.priority()) pass(run);
		if (!holder.by(run)) {
			taking.add(t);
			return Engine.PENDING;
		}
		holder.taken.add(t);
		return true;
	}

	/** Gives it to a script, with all that its scripts have waited for; who has it now stands still. */
	private void pass(R run) {
		if (holder != null) {
			letGo();
			interrupted.push(holder);
			still(holder.root, true);
		}
		holder = new Hold(run);
		for (Taking<R> t : List.copyOf(taking)) {
			if (!holder.by(t.run)) continue;
			taking.remove(t);
			holder.taken.add(t);
			resolve(t.call, true);
		}
		for (A a : List.copyOf(waiting)) {
			if (holder.by(run(a)) && waiting.remove(a)) start(a);
		}
	}

	/** Gives back what it took last. */
	public final void free(R run) {
		if (holder == null) return;
		for (int i = holder.taken.size() - 1; i >= 0; i--) {
			if (holder.taken.get(i).run != run) continue;
			holder.taken.remove(i);
			settle();
			return;
		}
	}

	/** Passes the character on when its holder is done with it, or no longer as important as one that waits. */
	public final void settle() {
		Taking<R> best = null;
		for (Taking<R> t : taking) if (best == null || t.priority > best.priority) best = t;
		if (holder != null && holder.done()) {
			letGo();
			holder = null;
		}
		while (holder == null && !interrupted.isEmpty()) {
			Hold back = interrupted.pop();
			still(back.root, false);
			if (!back.done()) holder = back;
		}
		if (best != null && (holder == null || best.priority > holder.priority())) pass(best.run);
		else if (holder == null && !waiting.isEmpty()) pass(run(waiting.getFirst()));
	}

	/** Starts an action, now or when the character is free. */
	public final Object start(A action) {
		if (holder == null) holder = new Hold(run(action));
		if (!holder.by(run(action))) {
			waiting.add(action);
			return Engine.PENDING;
		}
		for (A other : List.copyOf(holder.actions)) {
			if ((uses(other) & uses(action)) != 0) end(other, new ScriptError("Replaced", replaced(action, uses(other) & uses(action))));
		}
		holder.actions.add(action);
		begun(action);
		return Engine.PENDING;
	}

	private static String replaced(Object by, int both) {
		List<String> parts = new ArrayList<>(3);
		if ((both & Action.HANDS) != 0) parts.add("the hands");
		if ((both & Action.LEGS) != 0) parts.add("the legs");
		if ((both & Action.HEAD) != 0) parts.add("the head");
		return "replaced by " + (by instanceof Named n ? n.called() : "a newer action") + ": both need " + String.join(" and ", parts);
	}

	public final void end(A action, Object result) {
		if (holder == null || !holder.actions.remove(action)) return;
		ended(action);
		resolve(call(action), result);
	}

	/** The script stopped waiting for this call. */
	public final void cancel(long call) {
		taking.removeIf(t -> t.call == call);
		waiting.removeIf(a -> call(a) == call);
		if (holder != null) drop(holder, a -> call(a) == call);
		interrupted.forEach(h -> drop(h, a -> call(a) == call));
	}

	/** The script ended: whatever it held is free. */
	public final void forget(R run) {
		taking.removeIf(t -> t.run == run);
		waiting.removeIf(a -> run(a) == run);
		interrupted.removeIf(h -> {
			forget(h, run);
			return h.root == run;
		});
		if (holder != null && holder.by(run)) {
			forget(holder, run);
			settle();
		}
	}

	private void forget(Hold hold, R run) {
		hold.taken.removeIf(t -> t.run == run);
		drop(hold, a -> run(a) == run);
	}

	private void drop(Hold hold, Predicate<A> which) {
		hold.actions.removeIf(a -> {
			if (!which.test(a)) return false;
			ended(a);
			return true;
		});
	}
}
