package dev.psychomode.api;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonPrimitive;
import com.google.gson.JsonSerializer;
import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.agent.Questions;
import dev.psychomode.agent.Wake;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;

/** {@code agent}: how scripts speak to the AI agents that are connected. */
public final class AgentApi {
	private AgentApi() {}

	private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().serializeSpecialFloatingPointValues()
		.registerTypeAdapter(Double.class, (JsonSerializer<Double>) (d, type, c) -> d == Math.rint(d) && Math.abs(d) < 1e15 ? new JsonPrimitive(d.longValue()) : new JsonPrimitive(d)).create();
	private static final double LONGEST = 3600;
	private static final Questions<Run> QUESTIONS = new Questions<>() {
		@Override
		protected void resolve(long call, Object answer) {
			Engine.resolve(call, answer);
		}

		@Override
		protected void closed(int id) {
			Wake.GAME.known(id);
		}
	};

	public static Questions<Run> questions() {
		return QUESTIONS;
	}

	static void register() {
		later("agent.ask", a -> {
			String text = a.text(0);
			Args.Options o = a.options(1, "seconds", "otherwise", "data");
			if (!o.values().containsKey("otherwise") || !(o.get("seconds") instanceof Number)) {
				throw new ScriptError("TypeError", "agent.ask needs { seconds, otherwise }: how long it waits, and what it goes on with when nobody answers");
			}
			// Nobody can hear it.
			if (!Config.get().agents) return o.get("otherwise");
			long wait = (long) (Math.clamp(o.num("seconds", 0), 0, LONGEST) * 1000);
			var q = QUESTIONS.ask(a.run(), a.call(), text, o.get("data"), o.get("otherwise"), System.currentTimeMillis() + wait);
			Psychomode.scripts().log(a.run().id(), 0, "asks (question " + q.id() + "): " + with(text, q.data()));
			Wake.tell(Wake.Kind.QUESTION, a.run().root().name, "question " + q.id() + ", open for " + wait / 1000 + " s: " + with(text, q.data()), q.id());
			return Engine.PENDING;
		});
		now("agent.tell", a -> {
			String text = with(a.text(0), a.get(1));
			a.run().news(Run.News.TOLD, text);
			Psychomode.LOG.info("[{}] tells: {}", a.run().name, text);
			return null;
		});
	}

	private static String with(String text, Object data) {
		return data == null ? text : text + " " + GSON.toJson(data);
	}
}
