package dev.psychomode.agent;

import dev.psychomode.engine.ScriptError;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What scripts have asked agents. Each question ends once: by an answer, by its time, or with the script that waits for
 * it. Knows nothing of the game, so that it can be tested.
 *
 * @param <R> a script that runs
 */
public abstract class Questions<R> {
	/** @param until when it goes on with {@code otherwise}, in milliseconds */
	public record Question<R>(int id, R run, long call, String text, Object data, Object otherwise, long until) {}

	private final Map<Integer, Question<R>> open = new LinkedHashMap<>();
	/** Why the ones that are not open any more are not. */
	private final Map<Integer, String> ended = new HashMap<>();
	private int last;
	/** The most a script may have open: more is a loop that forgot to wait. */
	private static final int MOST = 20;

	protected abstract void resolve(long call, Object answer);

	/** It is not open any more, whatever the reason. */
	protected void closed(int id) {}

	public final Question<R> ask(R run, long call, String text, Object data, Object otherwise, long until) {
		if (open.values().stream().filter(o -> o.run == run).count() >= MOST) throw new ScriptError("TooMany", "this script has " + MOST + " open questions; wait for their answers with await");
		Question<R> q = new Question<>(++last, run, call, text, data, otherwise, until);
		open.put(q.id, q);
		return q;
	}

	/** Answers one, and gives the script that asked. */
	public final R answer(int id, Object value) {
		Question<R> q = open.get(id);
		if (q == null) throw new ScriptError(ended.containsKey(id) ? "question " + id + " is not open any more: " + ended.get(id) : "there is no question " + id);
		end(q, "it was answered");
		resolve(q.call, value);
		return q.run;
	}

	/** Those whose time is over take what they have for that. */
	public final void tick(long now) {
		if (open.isEmpty()) return;
		for (Question<R> q : List.copyOf(open.values())) {
			if (now < q.until) continue;
			end(q, "its time was over, and the script went on without an answer");
			resolve(q.call, q.otherwise);
		}
	}

	/** The script stopped waiting for this call. */
	public final void cancel(long call) {
		for (Question<R> q : List.copyOf(open.values())) if (q.call == call) end(q, "the script does not wait for it any more");
	}

	public final void forget(R run) {
		for (Question<R> q : List.copyOf(open.values())) if (q.run == run) end(q, "the script has ended");
	}

	private void end(Question<R> q, String why) {
		open.remove(q.id);
		ended.put(q.id, why);
		ended.remove(q.id - 200);
		closed(q.id);
	}

	public final List<Question<R>> open() {
		return List.copyOf(open.values());
	}
}
