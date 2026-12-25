package dev.psychomode.agent;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import dev.psychomode.Bundled;
import dev.psychomode.Psychomode;
import dev.psychomode.Soon;
import dev.psychomode.api.AgentApi;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import dev.psychomode.script.ScriptFile;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.player.LocalPlayer;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** The tools agents have. They are few on purpose: everything in the game is done by scripts. */
final class Tools {
	private Tools() {}

	private static final Gson GSON = new Gson();
	private static final int LONGEST = 24_000;

	private static String resource(String name) {
		try (InputStream in = Tools.class.getResourceAsStream("/psychomode/" + name)) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	private static JsonObject definitions() {
		return JsonParser.parseString(resource("agent-tools.json")).getAsJsonObject();
	}

	static JsonObject about() {
		return definitions().getAsJsonObject("initialize");
	}

	static JsonArray list() {
		return definitions().getAsJsonArray("tools");
	}

	/** @param agent tells agents apart, or is empty when that is not known */
	static JsonObject call(String name, JsonObject args, String agent) {
		Told told = told(agent);
		try {
			return switch (name) {
				case "docs" -> args.has("script") ? source(args.get("script").getAsString()) : docs(args.has("search") ? args.get("search").getAsString() : null);
				case "run" -> run(args, told);
				case "status" -> status(args, told);
				case "answer" -> answer(args, told);
				case "send" -> send(args, told);
				case "stop" -> stop(args, told);
				case "save" -> save(args);
				case "screenshot" -> screenshot();
				default -> text("There is no tool " + name + ".", true);
			};
		} catch (ScriptError e) {
			return text(e.getMessage(), true);
		} catch (InterruptedException e) {
			return text("The game is closing.", true);
		} catch (Exception e) {
			return text("That failed: " + e, true);
		}
	}

	private static JsonObject text(String text, boolean error) {
		return whole(text.length() > LONGEST ? text.substring(0, LONGEST) + "\n… (cut; " + text.length() + " characters)" : text, error);
	}

	/** As text for a reader, and as data for a program, which may get only that. */
	private static JsonObject both(String text, JsonObject data) {
		JsonObject out = text(text, false);
		out.add("structuredContent", data);
		return out;
	}

	/** Never cut. */
	private static JsonObject whole(String text, boolean error) {
		JsonObject part = new JsonObject();
		part.addProperty("type", "text");
		part.addProperty("text", text);
		return content(part, error);
	}

	private static JsonObject content(JsonObject part, boolean error) {
		JsonArray parts = new JsonArray();
		parts.add(part);
		JsonObject out = new JsonObject();
		out.add("content", parts);
		if (error) out.addProperty("isError", true);
		return out;
	}

	/** Runs something on the client thread and waits for it. */
	private static <T> T game(Callable<T> job) throws Exception {
		CompletableFuture<T> out = new CompletableFuture<>();
		Soon.run(() -> {
			try {
				out.complete(job.call());
			} catch (Throwable t) {
				out.completeExceptionally(t);
			}
		});
		return got(out);
	}

	private static <T> T got(CompletableFuture<T> out) throws Exception {
		try {
			return out.get(20, TimeUnit.SECONDS);
		} catch (ExecutionException e) {
			throw cause(e);
		} catch (TimeoutException e) {
			throw new ScriptError("the game does not answer");
		}
	}

	private static Exception cause(ExecutionException e) {
		return e.getCause() instanceof Exception x ? x : e;
	}

	// ---------- docs ----------

	/** The whole documentation, or the parts between blank lines that contain a word. */
	private static JsonObject docs(String search) throws Exception {
		Map<String, String> libraries = game(() -> Psychomode.scripts().libraries());
		Set<String> bundled = new HashSet<>();
		libraries.forEach((file, code) -> {
			if (Bundled.came(file, code)) bundled.add(file);
		});
		return whole(Docs.of(Bundled.docs(), libraries, bundled, search), false);
	}

	/** The code of what runs under a name, or else of the saved script, or of what last ran; or null. For the client thread. */
	private static String latest(String name) throws IOException {
		Run run = Psychomode.scripts().byName(name);
		if (run != null && run.alive()) return run.code;
		String saved = Psychomode.scripts().code(name);
		return saved != null || run == null ? saved : run.code;
	}

	private static JsonObject source(String name) throws Exception {
		String code = game(() -> latest(name));
		return code == null ? text("There is no script " + name + ". Status lists them.", true) : whole(code, false);
	}

	// ---------- scripts ----------

	/** What to answer instead of running or saving code with type errors, or null when it has none. */
	private static JsonObject wrong(String what, String name, String code, Map<String, Object> args) {
		String errors = Psychomode.scripts().check(name, code, args);
		if (errors.isEmpty()) return null;
		return text("It was not " + what + ", because of errors at these lines and columns:\n" + errors + "\nWhere the code is right all the same, // @ts-expect-error in the line above allows it.", true);
	}

	@SuppressWarnings("unchecked")
	private static JsonObject run(JsonObject args, Told told) throws Exception {
		Map<String, Object> given = args.has("args") ? GSON.fromJson(args.get("args"), Map.class) : null;
		String name = args.has("name") ? args.get("name").getAsString() : "agent";
		String code = args.has("code") ? args.get("code").getAsString() : null;
		if (args.has("edit")) {
			if (code != null) return text("Give code or edit, not both.", true);
			String of = args.has("script") ? args.get("script").getAsString() : name;
			Before before = game(() -> before(of));
			if (before == null) return text("Nothing has run as " + of + ", and no script has that name, so there is nothing to edit.", true);
			code = Edit.apply(before.code, GSON.fromJson(args.get("edit"), Object.class));
			name = before.name;
			if (given == null) given = before.args;
		} else if (code == null && !args.has("script")) return text("Give code to run, or the name of a script.", true);
		JsonObject wrong = code == null ? null : wrong("run", name, code, given);
		if (wrong != null) return wrong;
		String asName = name, what = code;
		Map<String, Object> with = given;
		return await(args.has("wait") ? args.get("wait").getAsDouble() : 15, told, () -> {
			Run r = what != null
				? Psychomode.scripts().launch(asName, what, with)
				: Psychomode.scripts().launch(args.get("script").getAsString(), with, null);
			r.agents = true;
			if (what != null && what.stripTrailing().endsWith("}")) told.blocks.add(r);
			return r;
		});
	}

	/** What an edit changes: the code, the name it runs under and the args it had. */
	private record Before(String code, String name, Map<String, Object> args) {}

	private static Before before(String of) throws IOException {
		String code = latest(of);
		if (code == null) return null;
		Run run = Psychomode.scripts().byName(of);
		return run == null ? new Before(code, ScriptFile.id(of), null) : new Before(code, run.script, run.args);
	}

	/** What an agent knows already, so that nothing wakes it twice. For the client thread only. */
	private static final class Told {
		/** The last line of each script. */
		final Map<Run, Long> lines = new WeakHashMap<>();
		final Set<Run> ends = java.util.Collections.newSetFromMap(new WeakHashMap<>());
		final Set<Integer> questions = new HashSet<>();
		/** Those whose code ends with a block. */
		final Set<Run> blocks = java.util.Collections.newSetFromMap(new WeakHashMap<>());
		/** When it last got something that a script told. */
		final Map<Run, Long> heard = new WeakHashMap<>();
	}

	/** Each time an agent wakes costs a turn of its model, so what a script tells in a loop comes together, in milliseconds. */
	private static final long QUIET = 10_000;

	private static final int AGENTS = 50;
	private static final Map<String, Told> TOLD = new LinkedHashMap<>(16, 0.75f, true) {
		@Override
		protected boolean removeEldestEntry(Map.Entry<String, Told> eldest) {
			return size() > AGENTS;
		}
	};

	private static Told told(String agent) {
		synchronized (TOLD) {
			return TOLD.computeIfAbsent(agent, a -> new Told());
		}
	}

	/** Whether there is something about a script that the agent does not know and wants to know at once. */
	private static boolean news(Run run, Told told) {
		if (!run.alive()) return told.lines.containsKey(run) && !told.ends.contains(run);
		boolean quiet = System.currentTimeMillis() - told.heard.getOrDefault(run, 0L) < QUIET;
		return run.log(told.lines.getOrDefault(run, 0L)).stream().anyMatch(l -> l.news() == Run.News.URGENT || l.news() == Run.News.TOLD && !quiet)
			|| AgentApi.questions().open().stream().anyMatch(q -> run.waitsFor(q.run()) && !told.questions.contains(q.id()));
	}

	/** For the client thread only, as is what they ask and tell. */
	private static final Waits<JsonObject> WAITS = new Waits<>();

	/** After whatever scripts may have done. */
	static void look() {
		WAITS.look();
	}

	/**
	 * Begins something on the client thread, waits until it is over or the time is up, and gives what is told then. The
	 * wait begins in the same visit to that thread, as each may take as long as a frame.
	 */
	private static JsonObject await(double seconds, Callable<Waits.Wait<JsonObject>> begin) throws Exception {
		Waits.Wait<JsonObject> wait = game(begin);
		try {
			return wait.told.get((long) (Math.clamp(seconds, 0, 300) * 1e9), TimeUnit.NANOSECONDS);
		} catch (TimeoutException e) {
			game(() -> {
				WAITS.giveUp(wait);
				return true;
			});
			return got(wait.told);
		} catch (ExecutionException e) {
			throw cause(e);
		}
	}

	/**
	 * Does something with a script on the client thread, waits until that script ends or there is news of it, and tells what
	 * is new about it. One that failed is no error of the call. Without time to wait it still has one turn, so that what it
	 * says to this at once is told; there are none while the game is paused.
	 */
	private static JsonObject await(double seconds, Told told, Callable<Run> first) throws Exception {
		return await(Math.max(seconds, TURN), () -> {
			Run run = first.call();
			long turns = Psychomode.turns();
			Soon.turn();
			return WAITS.begin(false, () -> !run.alive() || (seconds <= 0 ? Psychomode.turns() > turns : news(run, told)), () -> {
				JsonObject r = report(run, told);
				return both(Report.text(r), r);
			});
		});
	}

	/** The longest wait for a turn, in seconds. */
	private static final double TURN = 0.25;

	/** The last run of a script, for the client thread only. */
	private static Run ran(String name) {
		Run run = Psychomode.scripts().byName(name);
		if (run == null) throw new ScriptError("No script " + name + " has run.");
		return run;
	}

	private static JsonObject report(Run run, Told told) {
		JsonObject out = new JsonObject();
		out.addProperty("script", run.script);
		out.addProperty("name", run.name);
		out.addProperty("state", run.state().name().toLowerCase());
		out.addProperty("seconds", ((run.alive() ? System.currentTimeMillis() : run.ended) - run.started) / 100 / 10.0);
		if (!run.status.isEmpty()) out.addProperty("status", run.status);
		if (run.progress >= 0) out.addProperty("progress", run.progress);
		if (run.alive()) {
			String doing = Psychomode.body().doing(run);
			if (!doing.isEmpty()) out.addProperty("doing", doing);
			List<String> waiting = new ArrayList<>();
			if (Psychomode.body().blocked()) waiting.add("It waits for the player to close the screen that is open: " + Minecraft.getInstance().gui.screen().getTitle().getString());
			if (Psychomode.scripts().paused()) waiting.add("The player has taken the controls; scripts go on when they give them back.");
			if (!waiting.isEmpty()) out.addProperty("waiting", String.join("\n", waiting));
		}
		var open = AgentApi.questions().open().stream().filter(q -> run.waitsFor(q.run())).toList();
		List<Run.Line> lines = run.log(told.lines.getOrDefault(run, 0L));
		if (!lines.isEmpty()) told.lines.put(run, lines.getLast().number());
		else told.lines.putIfAbsent(run, 0L);
		if (lines.stream().anyMatch(l -> l.news() == Run.News.TOLD)) told.heard.put(run, System.currentTimeMillis());
		// Open questions come by themselves.
		Report.log(out, lines.stream().filter(l -> open.stream().noneMatch(q -> l.text().startsWith("asks (question " + q.id() + ")"))).toList());
		JsonArray questions = new JsonArray();
		// They wake an agent once, but are told as long as they are open.
		for (var q : open) {
			told.questions.add(q.id());
			Wake.GAME.known(q.id());
			JsonObject question = new JsonObject();
			question.addProperty("id", q.id());
			question.addProperty("seconds", Math.max(0, (q.until() - System.currentTimeMillis()) / 1000));
			question.addProperty("text", q.text());
			if (q.data() != null) question.add("data", Report.tree(q.data()));
			questions.add(question);
		}
		out.add("questions", questions);
		if (!run.alive()) told.ends.add(run);
		Wake.GAME.known(run);
		if (run.state() == Run.State.DONE) Report.result(out, run.result, told.blocks.contains(run));
		if (run.state() == Run.State.FAILED) {
			JsonObject error = new JsonObject();
			ScriptError failure = run.failure();
			error.addProperty("name", failure.name);
			error.addProperty("message", failure.getMessage());
			if (run.result instanceof Map<?, ?> e && e.get("line") instanceof Double line && line > 0) error.addProperty("line", line.intValue());
			out.add("error", error);
		}
		return out;
	}

	private static JsonObject player(LocalPlayer p) {
		JsonObject out = new JsonObject();
		out.addProperty("name", p.getName().getString());
		out.addProperty("dimension", p.level().dimension().identifier().getPath());
		out.addProperty("x", Math.round(p.getX() * 100) / 100.0);
		out.addProperty("y", Math.round(p.getY() * 100) / 100.0);
		out.addProperty("z", Math.round(p.getZ() * 100) / 100.0);
		out.addProperty("health", p.getHealth());
		out.addProperty("food", p.getFoodData().getFoodLevel());
		return out;
	}

	private static JsonObject status(JsonObject args, Told told) throws Exception {
		double wait = args.has("wait") ? args.get("wait").getAsDouble() : 0;
		return await(wait, () -> {
			Run one = args.has("script") ? ran(args.get("script").getAsString()) : null;
			return WAITS.begin(wait <= 0, () -> one != null ? !one.alive() || news(one, told)
				: Psychomode.scripts().alive().isEmpty() || Psychomode.scripts().all().stream().anyMatch(r -> r.parent == null && news(r, told)), () -> state(one, wait > 0, told));
		});
	}

	/** Of one script, or of all when that is null; one that waited for them knows the saved ones already. */
	private static JsonObject state(Run one, boolean waited, Told told) {
		JsonObject data = new JsonObject();
		StringBuilder out = new StringBuilder();
		LocalPlayer p = Minecraft.getInstance().player;
		if (p == null) {
			out.append("Not in a world.");
		} else {
			data.add("player", player(p));
			out.append("%s at %.1f %.1f %.1f, health %.0f, food %d".formatted(p.getName().getString(), p.getX(), p.getY(), p.getZ(), p.getHealth(), p.getFoodData().getFoodLevel()));
		}
		data.addProperty("paused", Psychomode.scripts().paused());
		if (Psychomode.scripts().paused()) out.append("\nThe player has the controls; scripts are paused.");
		if (Psychomode.scripts().broken() != null) {
			data.addProperty("broken", Psychomode.scripts().broken());
			out.append('\n').append(Psychomode.scripts().broken());
		}
		JsonArray scripts = new JsonArray();
		data.add("scripts", scripts);
		if (one != null) {
			JsonObject r = report(one, told);
			scripts.add(r);
			return both(Report.text(r), data);
		}
		for (Run r : Psychomode.scripts().all()) {
			if (!r.alive() && (r.parent != null || !news(r, told))) continue;
			JsonObject o = report(r, told);
			scripts.add(o);
			out.append("\n\n").append(Report.text(o));
		}
		if (waited) return both(out.toString(), data);
		JsonArray saved = new JsonArray();
		data.add("saved", saved);
		out.append("\n\nSaved scripts, with their args as they are when left out:");
		for (ScriptFile f : Psychomode.scripts().files()) {
			JsonObject o = new JsonObject();
			o.addProperty("usage", f.usage());
			o.addProperty("description", f.description());
			saved.add(o);
			out.append('\n').append(f.usage()).append(f.description().isEmpty() ? "" : ": " + f.description());
		}
		return both(out.toString(), data);
	}

	private static JsonObject answer(JsonObject args, Told told) throws Exception {
		if (!args.has("question") || !args.has("answer")) return text("Give the id of the question, and the answer.", true);
		// About the one that agents know of, when another script waits for it.
		return await(args.has("wait") ? args.get("wait").getAsDouble() : 0, told,
			() -> AgentApi.questions().answer(args.get("question").getAsInt(), GSON.fromJson(args.get("answer"), Object.class)).root());
	}

	private static JsonObject send(JsonObject args, Told told) throws Exception {
		if (!args.has("script") || !args.has("type")) return text("Give the script, and the type of the event.", true);
		return await(args.has("wait") ? args.get("wait").getAsDouble() : 0, told, () -> {
			Run run = ran(args.get("script").getAsString());
			Psychomode.scripts().send(run, args.get("type").getAsString(), GSON.fromJson(args.get("value"), Object.class));
			return run;
		});
	}

	private static JsonObject stop(JsonObject args, Told told) throws Exception {
		return game(() -> {
			if (!args.has("script")) {
				Psychomode.scripts().stopAll();
				return text("All scripts are stopped.", false);
			}
			Run run = Psychomode.scripts().byName(args.get("script").getAsString());
			if (run == null || !run.alive()) return text("That script is not running.", true);
			Psychomode.scripts().stop(run);
			return text(Report.text(report(run, told)), false);
		});
	}

	private static JsonObject save(JsonObject args) throws Exception {
		JsonObject wrong = wrong("saved", args.get("name").getAsString(), args.get("code").getAsString(), null);
		if (wrong != null) return wrong;
		Path file = game(() -> Psychomode.scripts().save(args.get("name").getAsString(), args.get("code").getAsString()));
		return text("Saved as " + Psychomode.scripts().dir().relativize(file).toString().replace('\\', '/') + "; the player sees it in the panel.", false);
	}

	// ---------- eyes ----------

	private static JsonObject screenshot() throws Exception {
		CompletableFuture<byte[]> png = new CompletableFuture<>();
		Minecraft mc = Minecraft.getInstance();
		mc.execute(() -> {
			try {
				var target = mc.gameRenderer.mainRenderTarget();
				int smaller = target.width > 1280 && target.width % 2 == 0 && target.height % 2 == 0 ? 2 : 1;
				Screenshot.takeScreenshot(target, smaller, image -> {
					try (NativeImage i = image) {
						Path file = Files.createTempFile("psychomode", ".png");
						i.writeToFile(file);
						png.complete(Files.readAllBytes(file));
						Files.delete(file);
					} catch (IOException e) {
						png.completeExceptionally(e);
					}
				});
			} catch (RuntimeException e) {
				png.completeExceptionally(e);
			}
		});
		JsonObject part = new JsonObject();
		part.addProperty("type", "image");
		part.addProperty("mimeType", "image/png");
		part.addProperty("data", Base64.getEncoder().encodeToString(png.get(20, TimeUnit.SECONDS)));
		return content(part, false);
	}
}
