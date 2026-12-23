package dev.psychomode;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.psychomode.act.Turns;
import dev.psychomode.agent.Questions;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.nav.Planner;
import dev.psychomode.nav.Terrain;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** Lets the tests in dev/tear call Java: one request a line on standard input, one answer a line on standard output. */
public final class TearHost {
	private static final Gson GSON = new Gson();

	public static void main(String[] args) throws Exception {
		PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
		System.setOut(System.err);
		BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
		for (String line; (line = in.readLine()) != null;) {
			JsonObject request = JsonParser.parseString(line).getAsJsonObject();
			Object answer;
			try {
				answer = switch (request.get("op").getAsString()) {
					case "plan" -> plan(request);
					case "turns" -> turns(request);
					case "questions" -> questions(request);
					case "wire" -> TearWire.send(request);
					default -> throw new IllegalArgumentException("no op " + request.get("op"));
				};
			} catch (Throwable t) {
				answer = Map.of("error", t.toString());
			}
			out.println(GSON.toJson(answer));
		}
	}

	/** An action of a script that uses some parts of the body. */
	private record Act(int run, long call, int uses) {}

	private static final class FakeTurns extends Turns<Integer, Act> {
		final Map<Integer, Integer> parents = new HashMap<>();
		final Set<Integer> still = new TreeSet<>();
		final List<Object> resolved = new ArrayList<>();

		@Override
		protected Integer root(Integer run) {
			return parents.getOrDefault(run, run);
		}

		@Override
		protected Integer run(Act a) {
			return a.run;
		}

		@Override
		protected long call(Act a) {
			return a.call;
		}

		@Override
		protected int uses(Act a) {
			return a.uses;
		}

		@Override
		protected void still(Integer root, boolean now) {
			if (now) still.add(root);
			else still.remove(root);
		}

		@Override
		protected void resolve(long call, Object result) {
			resolved.add(List.of(call, result instanceof ScriptError e ? e.name : "ok"));
		}

		@Override
		protected void begun(Act a) {}

		@Override
		protected void ended(Act a) {}

		@Override
		protected void letGo() {}
	}

	private static FakeTurns turns;

	/** One thing that a script or the game does, then what holds: who has the character, what runs, who stands still. */
	private static Object turns(JsonObject r) {
		int run = r.has("run") ? r.get("run").getAsInt() : 0;
		long call = r.has("call") ? r.get("call").getAsLong() : 0;
		switch (r.get("what").getAsString()) {
			case "new" -> {
				turns = new FakeTurns();
				r.getAsJsonObject("parents").entrySet().forEach(e -> turns.parents.put(Integer.valueOf(e.getKey()), e.getValue().getAsInt()));
			}
			case "take" -> {
				if (Boolean.TRUE.equals(turns.take(run, r.get("priority").getAsInt(), call))) turns.resolved.add(List.of(call, "ok"));
			}
			case "free" -> turns.free(run);
			case "act" -> turns.start(new Act(run, call, r.get("uses").getAsInt()));
			case "done" -> turns.actions().stream().filter(a -> a.call == call).forEach(a -> turns.end(a, true));
			case "cancel" -> turns.cancel(call);
			case "stop" -> {
				turns.forget(run);
				turns.still.remove(run);
			}
			default -> throw new IllegalArgumentException(r.toString());
		}
		// The game's next tick.
		turns.settle();
		List<Object> resolved = List.copyOf(turns.resolved);
		turns.resolved.clear();
		Map<String, Object> out = new HashMap<>();
		out.put("holder", turns.holder() == null ? 0 : turns.holder());
		out.put("running", turns.actions());
		out.put("still", turns.still);
		out.put("resolved", resolved);
		return out;
	}

	private static final List<Object> ANSWERED = new ArrayList<>();
	private static Questions<Integer> questions;

	/** One thing that happens to the questions of scripts; then what was answered by it, and which are open. */
	private static Object questions(JsonObject r) {
		long call = r.has("call") ? r.get("call").getAsLong() : 0;
		String refused = "";
		switch (r.get("what").getAsString()) {
			case "new" -> questions = new Questions<>() {
				@Override
				protected void resolve(long call, Object answer) {
					ANSWERED.add(List.of(call, answer));
				}
			};
			case "ask" -> questions.ask(r.get("run").getAsInt(), call, "?", null, "otherwise " + call, r.get("until").getAsLong());
			case "answer" -> {
				try {
					questions.answer(r.get("id").getAsInt(), "answer " + r.get("id").getAsInt());
				} catch (ScriptError e) {
					refused = e.getMessage();
				}
			}
			case "time" -> questions.tick(r.get("now").getAsLong());
			case "cancel" -> questions.cancel(call);
			case "stop" -> questions.forget(r.get("run").getAsInt());
			default -> throw new IllegalArgumentException(r.toString());
		}
		List<Object> answered = List.copyOf(ANSWERED);
		ANSWERED.clear();
		return Map.of("answered", answered, "refused", refused, "open", questions.open().stream().map(Questions.Question::id).toList());
	}

	private static final Map<Character, Terrain.Cell> CELLS = Map.of(
		'.', new Terrain.Cell(Terrain.Kind.AIR, 0, -1, false),
		'#', new Terrain.Cell(Terrain.Kind.SOLID, 1, 10, false),
		'B', new Terrain.Cell(Terrain.Kind.SOLID, 1, -1, false),
		's', new Terrain.Cell(Terrain.Kind.SOLID, 1, 5, true),
		'~', new Terrain.Cell(Terrain.Kind.WATER, 0, -1, false),
		'!', new Terrain.Cell(Terrain.Kind.LAVA, 0, -1, false),
		'|', new Terrain.Cell(Terrain.Kind.WALL, 1.5f, -1, false),
		'H', new Terrain.Cell(Terrain.Kind.CLIMB, 0, -1, false),
		'?', new Terrain.Cell(Terrain.Kind.UNKNOWN, 0, -1, false));

	/** {@code cells} has a character for each cell, x first, then z, then y from below; around it nothing is loaded. */
	private static Object plan(JsonObject r) {
		int size = r.get("size").getAsInt(), height = r.get("height").getAsInt();
		String cells = r.get("cells").getAsString();
		Terrain terrain = (x, y, z) -> CELLS.get(x < 0 || y < 0 || z < 0 || x >= size || z >= size || y >= height ? '?' : cells.charAt((y * size + z) * size + x));
		JsonArray from = r.getAsJsonArray("from"), to = r.getAsJsonArray("to");
		int gx = to.get(0).getAsInt(), gy = to.get(1).getAsInt(), gz = to.get(2).getAsInt();
		Planner.Goal goal = new Planner.Goal() {
			@Override
			public boolean reached(int x, int y, int z) {
				return x == gx && y == gy && z == gz;
			}

			@Override
			public double distance(int x, int y, int z) {
				return Math.max(Math.abs(x - gx), Math.abs(z - gz));
			}
		};
		Planner.Path path = new Planner(terrain, r.get("dig").getAsBoolean(), r.get("blocks").getAsInt(), 50_000)
			.find(from.get(0).getAsInt(), from.get(1).getAsInt(), from.get(2).getAsInt(), goal);
		if (path == null) return Map.of();
		List<Object> steps = new ArrayList<>();
		for (Planner.Step s : path.steps()) steps.add(Map.of("at", new int[] {s.x(), s.y(), s.z()}, "move", s.move().name(), "dig", s.dig()));
		return Map.of("complete", path.complete(), "steps", steps);
	}
}
