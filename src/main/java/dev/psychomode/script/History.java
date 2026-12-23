package dev.psychomode.script;

import dev.psychomode.Json;
import dev.psychomode.Psychomode;
import dev.psychomode.api.Args;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The last runs of each script, to compare them: with which options, for how long, and what came out. */
public final class History {
	private History() {}

	private static final int RUNS = 20;
	/** A result longer than this as JSON is left out. */
	private static final int LONGEST = 2000;

	private static Path file(String script) {
		return Psychomode.dir().resolve("runs").resolve(Json.file(script));
	}

	/** The oldest first. */
	public static List<?> of(String script) {
		return Json.read(file(script)).get("runs") instanceof List<?> l ? l : List.of();
	}

	static void add(Run run) {
		Map<String, Object> entry = Args.map("at", Instant.ofEpochMilli(run.started).truncatedTo(ChronoUnit.SECONDS).toString(), "args", run.args, "state", run.state().name().toLowerCase(), "seconds", (run.ended - run.started) / 100 / 10.0);
		if (run.error != null) entry.put("error", run.error);
		if (run.result != null && Json.text(run.result).length() <= LONGEST) entry.put("result", run.result);
		List<Object> all = new ArrayList<>(of(run.script));
		all.add(entry);
		try {
			Json.save(file(run.script), Map.of("script", run.script, "runs", all.subList(Math.max(0, all.size() - RUNS), all.size())));
		} catch (IOException e) {
			Psychomode.LOG.warn("the run of {} could not be noted", run.script, e);
		}
	}
}
