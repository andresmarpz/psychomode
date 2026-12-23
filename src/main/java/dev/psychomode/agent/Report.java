package dev.psychomode.agent;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import com.google.gson.JsonSerializer;
import dev.psychomode.script.Run;

import java.util.List;

/**
 * What an agent is told of a script. It is data first, as programs such as OpenCode's Code Mode get only that; the words
 * are made from it, so neither has something that the other lacks. Its shape is the outputSchema in agent-tools.json.
 */
public final class Report {
	private Report() {}

	/** A script's numbers are all doubles; whole ones are written as such, and what JSON has no number for as text. */
	private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().serializeNulls()
		.registerTypeAdapter(Double.class, (JsonSerializer<Double>) (d, type, c) -> !Double.isFinite(d) ? new JsonPrimitive(d.toString())
			: d == Math.rint(d) && Math.abs(d) < 1e15 ? new JsonPrimitive(d.longValue()) : new JsonPrimitive(d)).create();

	/** The most characters of a log at once, and of a result. */
	static final int LOG = 16_000, RESULT = 100_000;

	/** A value of a script. */
	public static JsonElement tree(Object value) {
		return GSON.toJsonTree(value);
	}

	/** The newest lines that fit, and how many older ones do not. */
	public static void log(JsonObject to, List<Run.Line> lines) {
		int first = lines.size();
		for (int room = LOG; first > 0 && (room -= lines.get(first - 1).text().length() + 1) >= 0; ) first--;
		JsonArray log = new JsonArray();
		for (Run.Line l : lines.subList(first, lines.size())) {
			JsonObject line = new JsonObject();
			line.addProperty("level", l.level() == 2 ? "error" : l.level() == 1 ? "warning" : "info");
			line.addProperty("text", l.text());
			if (l.news() != Run.News.NO) line.addProperty("news", true);
			log.add(line);
		}
		to.add("log", log);
		if (first > 0) to.addProperty("skipped", first);
	}

	/** @param block whether its code ends with a block, whose value is lost */
	public static void result(JsonObject to, Object value, boolean block) {
		JsonElement result = tree(value);
		int length = result.toString().length();
		if (length > RESULT) to.addProperty("note", "Its result has " + length + " characters, too many to give here, and was left out. Return less of it.");
		else to.add("result", result);
		if (value == null && block) to.addProperty("note", "It returned nothing. What a script returns is its last expression at the top level; one inside a block, such as of if, for or try, is lost.");
	}

	/** The same in words. */
	public static String text(JsonObject r) {
		StringBuilder out = new StringBuilder(r.get("name").getAsString() + ": " + r.get("state").getAsString() + " after " + r.get("seconds").getAsString() + " s");
		if (r.has("status")) out.append(" · ").append(r.get("status").getAsString());
		if (r.has("progress")) out.append(" · ").append(Math.round(r.get("progress").getAsDouble() * 100)).append(" %");
		if (r.has("doing")) out.append("\nnow: ").append(r.get("doing").getAsString());
		if (r.has("waiting")) out.append('\n').append(r.get("waiting").getAsString());
		if (r.has("skipped")) out.append("\n… (").append(r.get("skipped").getAsInt()).append(" older lines left out)");
		for (JsonElement e : r.getAsJsonArray("log")) {
			JsonObject l = e.getAsJsonObject();
			String level = l.get("level").getAsString();
			out.append('\n').append(l.has("news") ? "news: " : level.equals("info") ? "" : level + ": ").append(l.get("text").getAsString());
		}
		for (JsonElement e : r.getAsJsonArray("questions")) {
			JsonObject q = e.getAsJsonObject();
			out.append("\nopen question ").append(q.get("id").getAsInt()).append(", for ").append(q.get("seconds").getAsLong()).append(" s more: ").append(q.get("text").getAsString());
			if (q.has("data")) out.append(' ').append(GSON.toJson(q.get("data")));
		}
		if (r.has("result") && !r.get("result").isJsonNull()) out.append("\nresult: ").append(GSON.toJson(r.get("result")));
		if (r.has("note")) out.append('\n').append(r.get("note").getAsString());
		return out.toString();
	}
}
