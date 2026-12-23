package dev.psychomode.agent;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import dev.psychomode.Bundled;
import dev.psychomode.Json;
import dev.psychomode.Psychomode;
import dev.psychomode.act.Items;
import dev.psychomode.api.AgentApi;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.History;
import dev.psychomode.script.Run;
import dev.psychomode.script.ScriptFile;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.player.LocalPlayer;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** The tools agents have. They are few on purpose: everything in the game is done by scripts. */
public final class Tools {
	private Tools() {}

	private static final int LONGEST = 24_000;

	/** The tools as agents get them: where several give the same, the file has its schema once, and its name in the others. */
	public static JsonObject definitions() {
		JsonObject all = JsonParser.parseString(Bundled.text("agent-tools.json")).getAsJsonObject();
		JsonObject shared = all.remove("schemas").getAsJsonObject();
		for (JsonElement tool : all.getAsJsonArray("tools")) {
			JsonElement out = tool.getAsJsonObject().get("outputSchema");
			if (out != null) tool.getAsJsonObject().add("outputSchema", shared.get(out.getAsString()));
		}
		return all;
	}

	static JsonObject about() {
		return definitions().getAsJsonObject("initialize");
	}

	static JsonArray list() {
		return definitions().getAsJsonArray("tools");
	}

	static JsonObject call(String name, JsonObject args) {
		try {
			return switch (name) {
				case "docs" -> docs(args.has("search") ? args.get("search").getAsString() : null);
				case "run" -> run(args);
				case "status" -> status(args);
				case "answer" -> answer(args);
				case "send" -> send(args);
				case "stop" -> stop(args);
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
		JsonObject part = new JsonObject();
		part.addProperty("type", "text");
		part.addProperty("text", text.length() > LONGEST ? text.substring(0, LONGEST) + "\n… (cut; " + text.length() + " characters)" : text);
		return content(part, error);
	}

	/** What came of it, as text for a reader and as data for a program. */
	private static JsonObject both(String text, JsonObject data) {
		JsonObject out = text(text, false);
		out.add("structuredContent", data);
		return out;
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
		Minecraft.getInstance().execute(() -> {
			try {
				out.complete(job.call());
			} catch (Throwable t) {
				out.completeExceptionally(t);
			}
		});
		try {
			return out.get(20, TimeUnit.SECONDS);
		} catch (ExecutionException e) {
			throw e.getCause() instanceof Exception x ? x : e;
		} catch (TimeoutException e) {
			throw new ScriptError("the game does not answer");
		}
	}

	// ---------- docs ----------

	/** The whole documentation, or the parts between blank lines that contain a word. Never cut. */
	private static JsonObject docs(String search) throws Exception {
		StringBuilder all = new StringBuilder(Bundled.docs());
		game(() -> Psychomode.scripts().libraries()).forEach((file, code) -> all.append("\n// ---------- import { ... } from './").append(file).append("' ----------\n\n").append(ScriptFile.exports(code)));
		StringBuilder out = new StringBuilder();
		if (search == null || search.isBlank()) out.append(all);
		else for (String part : all.toString().split("\n\n")) if (part.toLowerCase().contains(search.toLowerCase())) out.append(part).append("\n\n");
		JsonObject part = new JsonObject();
		part.addProperty("type", "text");
		part.addProperty("text", out.isEmpty() ? "Nothing about \"" + search + "\". Call docs without search for everything." : out.toString());
		return content(part, false);
	}

	// ---------- scripts ----------

	@SuppressWarnings("unchecked")
	private static JsonObject run(JsonObject args) throws Exception {
		Map<String, Object> given = args.has("args") ? (Map<String, Object>) Json.value(args.getAsJsonObject("args")) : null;
		boolean code = args.has("code");
		if (!code && !args.has("script")) return text("Give code to run, or the name of a script.", true);
		Run run = game(() -> code
			? Psychomode.scripts().launch(args.has("name") ? args.get("name").getAsString() : "agent", args.get("code").getAsString(), given)
			: Psychomode.scripts().launch(args.get("script").getAsString(), given, null));
		return waitFor(run, args, 15);
	}

	/** The last line of each script that agents were told; of one that has ended, the end was told too. */
	private static final Map<Run, Long> TOLD = new java.util.WeakHashMap<>();
	private static final long ALL = Long.MAX_VALUE;

	/** What an agent does not know yet of a script and wants to know at once, or null. */
	private static String news(Run run) {
		long told = TOLD.getOrDefault(run, 0L);
		for (Run.Line l : run.log(told)) if (l.kind().news()) return l.kind().name().toLowerCase();
		return !run.alive() && told != ALL ? "ended" : null;
	}

	/** Waits until something is so, asked on the client thread, or the time is up. */
	private static void await(JsonObject args, double otherwise, Callable<Boolean> test) throws Exception {
		double seconds = args.has("wait") ? args.get("wait").getAsDouble() : otherwise;
		// Those that ask give up after 300 themselves.
		long until = System.nanoTime() + (long) (Math.clamp(seconds, 0, 290) * 1e9);
		while (System.nanoTime() < until && !game(test)) Thread.sleep(50);
	}

	/** Waits until a script ends or has news, and tells what is new about it. */
	private static JsonObject waitFor(Run run, JsonObject args, double otherwise) throws Exception {
		await(args, otherwise, () -> !run.alive() || news(run) != null);
		return game(() -> {
			JsonObject r = describe(run);
			return both(told(r), r);
		});
	}

	/** Everything an agent does not know yet of a script, which it knows then. */
	private static JsonObject describe(Run run) {
		JsonObject o = new JsonObject();
		o.addProperty("script", run.script);
		o.addProperty("state", run.state().name().toLowerCase());
		o.addProperty("seconds", ((run.alive() ? System.currentTimeMillis() : run.ended) - run.started) / 100 / 10.0);
		String news = news(run);
		if (news != null) o.addProperty("news", news);
		if (!run.status.isEmpty()) o.addProperty("status", run.status);
		if (run.progress >= 0) o.addProperty("progress", run.progress);
		if (run.alive()) {
			String doing = Psychomode.body().doing(run);
			if (!doing.isEmpty()) o.addProperty("doing", doing);
			if (Psychomode.scripts().paused() && !run.background) o.addProperty("waiting", "The player has the controls; it goes on when they give them back.");
			else if (Psychomode.body().blocked()) o.addProperty("waiting", "It waits for the player to close the screen that is open: " + Minecraft.getInstance().gui.screen().getTitle().getString());
		}
		JsonArray log = new JsonArray();
		long told = TOLD.getOrDefault(run, 0L);
		for (Run.Line l : run.log(told)) {
			JsonObject line = new JsonObject();
			line.addProperty("kind", l.kind().name().toLowerCase());
			line.addProperty("text", l.text());
			if (l.data() != null) line.add("data", Json.tree(l.data()));
			log.add(line);
			told = l.number();
		}
		o.add("log", log);
		TOLD.put(run, run.alive() ? told : ALL);
		JsonArray questions = new JsonArray();
		for (var q : AgentApi.questions().open()) {
			if (!run.waitsFor(q.run())) continue;
			JsonObject question = new JsonObject();
			question.addProperty("id", q.id());
			question.addProperty("text", q.text());
			if (q.data() != null) question.add("data", Json.tree(q.data()));
			question.addProperty("seconds", Math.max(0, (q.until() - System.currentTimeMillis()) / 1000));
			questions.add(question);
		}
		if (!questions.isEmpty()) o.add("questions", questions);
		if (run.state() == Run.State.DONE && run.result != null) o.add("result", Json.tree(run.result));
		if (run.error != null) {
			JsonObject error = new JsonObject();
			ScriptError e = run.failure();
			error.addProperty("name", e.name);
			error.addProperty("message", e.getMessage());
			if (run.failure.get("line") instanceof Double line && line > 0) error.addProperty("line", line.intValue());
			o.add("error", error);
		}
		return o;
	}

	/** The same in words. */
	private static String told(JsonObject r) {
		StringBuilder out = new StringBuilder(r.get("script").getAsString() + ": " + r.get("state").getAsString() + " after " + r.get("seconds").getAsString() + " s");
		if (r.has("status")) out.append(" · ").append(r.get("status").getAsString());
		if (r.has("progress")) out.append(" · ").append(Math.round(r.get("progress").getAsDouble() * 100)).append(" %");
		if (r.has("doing")) out.append("\nnow: ").append(r.get("doing").getAsString());
		if (r.has("waiting")) out.append('\n').append(r.get("waiting").getAsString());
		for (JsonElement e : r.getAsJsonArray("log")) {
			JsonObject l = e.getAsJsonObject();
			String kind = l.get("kind").getAsString();
			out.append('\n').append(kind.equals("log") ? "" : kind + ": ").append(l.get("text").getAsString());
			if (l.has("data")) out.append(' ').append(l.get("data"));
		}
		if (r.has("questions")) for (JsonElement e : r.getAsJsonArray("questions")) {
			JsonObject q = e.getAsJsonObject();
			out.append("\nIt waits ").append(q.get("seconds").getAsString()).append(" s more for an answer to question ").append(q.get("id").getAsString()).append('.');
		}
		if (r.has("result")) out.append("\nresult: ").append(r.get("result"));
		return out.toString();
	}

	private static Run find(JsonObject args) throws Exception {
		String name = args.get("script").getAsString();
		Run run = game(() -> Psychomode.scripts().byName(name));
		if (run == null) throw new ScriptError("NoScript", "No script " + name + " has run.");
		return run;
	}

	private static JsonObject status(JsonObject args) throws Exception {
		if (args.has("script")) {
			Run run = find(args);
			await(args, 0, () -> !run.alive() || news(run) != null);
			return game(() -> {
				JsonObject o = about(List.of(run));
				if (args.has("history") && args.get("history").getAsBoolean()) o.add("history", Json.tree(History.of(run.script)));
				return both(told(o.getAsJsonArray("runs").get(0).getAsJsonObject()) + (o.has("history") ? "\n\nIts last runs, the oldest first:\n" + lines(o.getAsJsonArray("history")) : ""), o);
			});
		}
		Callable<List<Run>> those = () -> Psychomode.scripts().all().stream().filter(r -> r.alive() || r.parent == null && news(r) != null).toList();
		await(args, 0, () -> Psychomode.scripts().alive().isEmpty() || Psychomode.scripts().all().stream().anyMatch(r -> r.parent == null && news(r) != null));
		return game(() -> {
			JsonObject o = about(those.call());
			StringBuilder out = new StringBuilder();
			if (!o.has("player")) out.append("Not in a world.");
			else {
				JsonObject p = o.getAsJsonObject("player");
				out.append("%s at %s %s %s in %s, health %s, food %s".formatted(p.get("name").getAsString(), p.get("x"), p.get("y"), p.get("z"), p.get("dimension").getAsString(), p.get("health"), p.get("food")));
			}
			if (Psychomode.scripts().broken() != null) out.append('\n').append(Psychomode.scripts().broken());
			if (o.get("paused").getAsBoolean()) out.append("\nThe player has the controls; scripts are paused.");
			for (JsonElement r : o.getAsJsonArray("runs")) out.append("\n\n").append(told(r.getAsJsonObject()));
			if (args.has("wait")) return both(out.toString(), o);
			JsonArray saved = new JsonArray();
			for (ScriptFile f : Psychomode.scripts().files()) saved.add(f.usage() + (f.description().isEmpty() ? "" : ": " + f.description()));
			o.add("saved", saved);
			return both(out.append("\n\nSaved scripts, with their args as they are when left out:\n").append(lines(saved)).toString(), o);
		});
	}

	private static String lines(JsonArray all) {
		List<String> out = new ArrayList<>();
		for (JsonElement e : all) out.add(e.isJsonPrimitive() ? e.getAsString() : e.toString());
		return String.join("\n", out);
	}

	/** Where the player is, and some scripts. */
	private static JsonObject about(List<Run> runs) {
		JsonObject o = new JsonObject();
		LocalPlayer p = Minecraft.getInstance().player;
		if (p != null) {
			JsonObject me = new JsonObject();
			me.addProperty("name", p.getName().getString());
			me.addProperty("x", Math.round(p.getX() * 10) / 10.0);
			me.addProperty("y", Math.round(p.getY() * 10) / 10.0);
			me.addProperty("z", Math.round(p.getZ() * 10) / 10.0);
			me.addProperty("dimension", Items.shorten(p.level().dimension().identifier()));
			me.addProperty("health", Math.round(p.getHealth()));
			me.addProperty("food", p.getFoodData().getFoodLevel());
			o.add("player", me);
		}
		o.addProperty("paused", Psychomode.scripts().paused());
		JsonArray all = new JsonArray();
		for (Run r : runs) all.add(describe(r));
		o.add("runs", all);
		return o;
	}

	private static JsonObject answer(JsonObject args) throws Exception {
		if (!args.has("answer")) return text("Give the answer too.", true);
		Run run = game(() -> AgentApi.questions().answer(args.get("question").getAsInt(), Json.value(args.get("answer"))));
		// The one that agents know of, when another script waits for it.
		return waitFor(run.root(), args, 0);
	}

	private static JsonObject send(JsonObject args) throws Exception {
		Run run = find(args);
		game(() -> {
			if (!run.alive()) throw new ScriptError("NotRunning", run.script + " is not running.");
			Psychomode.scripts().send(run, args.get("type").getAsString(), Json.value(args.get("value")));
			return null;
		});
		return waitFor(run, args, 0);
	}

	private static JsonObject stop(JsonObject args) throws Exception {
		if (!args.has("script")) return game(() -> {
			Psychomode.scripts().stopAll();
			return text("All scripts are stopped.", false);
		});
		Run run = find(args);
		return game(() -> {
			if (!run.alive()) return text(run.script + " is not running.", true);
			Psychomode.scripts().stop(run);
			return text(told(describe(run)), false);
		});
	}

	private static JsonObject save(JsonObject args) throws Exception {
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
