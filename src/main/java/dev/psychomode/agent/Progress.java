package dev.psychomode.agent;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.api.AgentApi;
import dev.psychomode.script.Run;

import java.util.List;
import java.util.Map;
import java.util.WeakHashMap;

/**
 * Notices that a script of an agent is stuck: how far it says it is has not changed for long. Not its status, its log or
 * where it stands, as those go on changing. One that never says how far it is may well be waiting, as guard does.
 */
public final class Progress {
	private Progress() {}

	/** In milliseconds. */
	public static long stuck = 5 * 60_000;

	private static final class Seen {
		List<Double> far;
		long since;
		boolean told;
	}

	private static final Map<Run, Seen> SEEN = new WeakHashMap<>();
	private static long last;

	public static void tick() {
		long now = System.currentTimeMillis();
		if (!Config.get().wake || now - last < 1000) return;
		last = now;
		for (Run run : Psychomode.scripts().alive()) {
			if (!run.agents) continue;
			Seen seen = SEEN.computeIfAbsent(run, r -> new Seen());
			// With those it has called, which do the work for it.
			List<Double> far = Psychomode.scripts().alive().stream().filter(r -> run.waitsFor(r) && r.progress >= 0).map(r -> r.progress).toList();
			if (!far.equals(seen.far)) {
				seen.far = far;
				seen.told = false;
				seen.since = now;
			}
			boolean waits = run.state() != Run.State.RUNNING || Psychomode.scripts().paused() || Psychomode.body().blocked()
				|| AgentApi.questions().open().stream().anyMatch(q -> run.waitsFor(q.run()));
			// The time that it had to wait does not count.
			if (waits) seen.since = now;
			if (far.isEmpty() || seen.told || now - seen.since < stuck) continue;
			seen.told = true;
			Wake.tell(Wake.Kind.STUCK, run.name, "no progress for " + (now - seen.since) / 1000 + " s, at " + Math.round(far.getLast() * 100) + " %" + (run.status.isEmpty() ? "" : ": " + run.status), run);
		}
	}
}
