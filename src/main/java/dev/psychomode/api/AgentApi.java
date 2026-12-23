package dev.psychomode.api;

import dev.psychomode.Config;
import dev.psychomode.agent.Questions;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;

/** {@code agent}: how scripts speak to the AI agents that are connected. */
public final class AgentApi {
	private AgentApi() {}

	private static final double LONGEST = 3600;
	private static final Questions<Run> QUESTIONS = new Questions<>() {
		@Override
		protected void resolve(long call, Object answer) {
			Engine.resolve(call, answer);
		}
	};

	public static Questions<Run> questions() {
		return QUESTIONS;
	}

	static void register() {
		later("agent.ask", a -> {
			String text = a.text(0);
			Args.Options o = a.options(1);
			if (!o.values().containsKey("otherwise") || !(o.get("seconds") instanceof Number)) throw new ScriptError("TypeError", "agent.ask needs { seconds, otherwise }: how long it waits, and what it goes on with when nobody answers");
			// Nobody can hear it.
			if (!Config.get().agents) return o.get("otherwise");
			double seconds = Math.clamp(o.num("seconds", 0), 0, LONGEST);
			var q = QUESTIONS.ask(a.run(), a.call(), text, o.get("data"), o.get("otherwise"), System.currentTimeMillis() + (long) (seconds * 1000));
			a.run().news(Run.Kind.ASKS, "question " + q.id() + ": " + text, q.data());
			return Engine.PENDING;
		});
		now("agent.tell", a -> {
			a.run().news(Run.Kind.TELLS, a.text(0), a.get(1));
			return null;
		});
	}
}
