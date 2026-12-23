package dev.psychomode.agent;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import com.google.gson.JsonSerializer;
import com.mojang.blaze3d.platform.NativeImage;
import dev.psychomode.Bundled;
import dev.psychomode.Psychomode;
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
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** The tools agents have. They are few on purpose: everything in the game is done by scripts. */
final class Tools {
	private Tools() {}

	/** A script's numbers are all doubles; whole ones are written as such. */
	private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().serializeSpecialFloatingPointValues()
		.registerTypeAdapter(Double.class, (JsonSerializer<Double>) (d, type, c) -> d == Math.rint(d) && Math.abs(d) < 1e15 ? new JsonPrimitive(d.longValue()) : new JsonPrimitive(d)).create();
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

	static JsonObject call(String name, JsonObject args) {
		try {
			return switch (name) {
				case "docs" -> args.has("script") ? source(args.get("script").getAsString()) : docs(args.has("search") ? args.get("search").getAsString() : null);
				case "run" -> run(args);
				case "status" -> status(args);
				case "answer" -> answer(args);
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
		return whole(text.length() > LONGEST ? text.substring(0, LONGEST) + "\n… (cut; " + text.length() + " characters)" : text, error);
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

	/** The whole documentation, or the parts between blank lines that contain a word. */
	private static JsonObject docs(String search) throws Exception {
		StringBuilder all = new StringBuilder(Bundled.docs());
		game(() -> Psychomode.scripts().libraries()).forEach((file, code) -> all.append("\n// ---------- import { ... } from './").append(file).append("' ----------\n\n").append(ScriptFile.exports(code)));
		StringBuilder out = new StringBuilder();
		if (search == null || search.isBlank()) out.append(all);
		else for (String part : all.toString().split("\n\n")) if (part.toLowerCase().contains(search.toLowerCase())) out.append(part).append("\n\n");
		return whole(out.isEmpty() ? "Nothing about \"" + search + "\". Call docs without search for everything." : out.toString(), false);
	}

	private static JsonObject source(String name) throws Exception {
		String code = game(() -> Psychomode.scripts().code(name));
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
	private static JsonObject run(JsonObject args) throws Exception {
		Map<String, Object> given = args.has("args") ? GSON.fromJson(args.get("args"), Map.class) : null;
		boolean code = args.has("code");
		if (!code && !args.has("script")) return text("Give code to run, or the name of a script.", true);
		String name = args.has("name") ? args.get("name").getAsString() : "agent";
		JsonObject wrong = code ? wrong("run", name, args.get("code").getAsString(), given) : null;
		if (wrong != null) return wrong;
		Run run = game(() -> code
			? Psychomode.scripts().launch(name, args.get("code").getAsString(), given)
			: Psychomode.scripts().launch(args.get("script").getAsString(), given, null));
		return waitFor(run, args.has("wait") ? args.get("wait").getAsDouble() : 15);
	}

	private static final Map<Run, Long> SEEN = new java.util.WeakHashMap<>();

	/** Waits until a script ends, asks something or the time is up, and tells what is new about it. */
	private static JsonObject waitFor(Run run, double seconds) throws Exception {
		long until = System.nanoTime() + (long) (Math.clamp(seconds, 0, 300) * 1e9);
		while (System.nanoTime() < until && game(() -> run.alive() && !asks(run))) Thread.sleep(50);
		return game(() -> text(report(run), run.state() == Run.State.FAILED));
	}

	/** Whether it, or a script that it waits for, has a question open. */
	private static boolean asks(Run run) {
		return AgentApi.questions().open().stream().anyMatch(q -> run.waitsFor(q.run()));
	}

	private static String report(Run run) {
		StringBuilder out = new StringBuilder(run.name + ": " + run.state().name().toLowerCase());
		out.append(" after ").append(((run.alive() ? System.currentTimeMillis() : run.ended) - run.started) / 100 / 10.0).append(" s");
		if (!run.status.isEmpty()) out.append(" · ").append(run.status);
		if (run.progress >= 0) out.append(" · ").append(Math.round(run.progress * 100)).append(" %");
		String doing = run.alive() ? Psychomode.body().doing(run) : "";
		if (!doing.isEmpty()) out.append("\nnow: ").append(doing);
		if (run.alive() && Psychomode.body().blocked()) out.append("\nIt waits for the player to close the screen that is open: ").append(Minecraft.getInstance().gui.screen().getTitle().getString());
		if (Psychomode.scripts().paused() && run.alive()) out.append("\nThe player has taken the controls; scripts go on when they give them back.");
		long seen;
		synchronized (SEEN) {
			seen = SEEN.getOrDefault(run, 0L);
		}
		for (Run.Line l : run.log(seen)) {
			out.append('\n').append(l.level() == 2 ? "error: " : l.level() == 1 ? "warning: " : "").append(l.text());
			seen = l.number();
		}
		synchronized (SEEN) {
			SEEN.put(run, seen);
		}
		// Always told, as another agent may have read the line in the log.
		for (var q : AgentApi.questions().open()) {
			if (!run.waitsFor(q.run())) continue;
			out.append("\nopen question ").append(q.id()).append(", for ").append(Math.max(0, (q.until() - System.currentTimeMillis()) / 1000)).append(" s more: ").append(q.text());
			if (q.data() != null) out.append(' ').append(GSON.toJson(q.data()));
		}
		if (run.state() == Run.State.DONE && run.result != null) out.append("\nresult: ").append(GSON.toJson(run.result));
		return out.toString();
	}

	private static JsonObject status(JsonObject args) throws Exception {
		if (args.has("script")) {
			String name = args.get("script").getAsString();
			Run run = game(() -> Psychomode.scripts().byName(name));
			if (run == null) return text("No script " + name + " has run.", true);
			return waitFor(run, args.has("wait") ? args.get("wait").getAsDouble() : 0);
		}
		return game(() -> {
			StringBuilder out = new StringBuilder();
			LocalPlayer p = Minecraft.getInstance().player;
			if (p == null) {
				out.append("Not in a world.");
			} else {
				out.append("%s at %.1f %.1f %.1f, health %.0f, food %d".formatted(p.getName().getString(), p.getX(), p.getY(), p.getZ(), p.getHealth(), p.getFoodData().getFoodLevel()));
			}
			if (Psychomode.scripts().broken() != null) out.append('\n').append(Psychomode.scripts().broken());
			if (Psychomode.scripts().paused()) out.append("\nThe player has the controls; scripts are paused.");
			for (Run r : Psychomode.scripts().alive()) out.append("\n\n").append(report(r));
			List<String> files = new ArrayList<>();
			for (ScriptFile f : Psychomode.scripts().files()) files.add(f.usage() + (f.description().isEmpty() ? "" : ": " + f.description()));
			out.append("\n\nSaved scripts, with their args as they are when left out:\n").append(String.join("\n", files));
			return text(out.toString(), false);
		});
	}

	private static JsonObject answer(JsonObject args) throws Exception {
		if (!args.has("question") || !args.has("answer")) return text("Give the id of the question, and the answer.", true);
		Run run = game(() -> AgentApi.questions().answer(args.get("question").getAsInt(), GSON.fromJson(args.get("answer"), Object.class)));
		// The one that agents know of, when another script waits for it.
		return waitFor(run.root(), args.has("wait") ? args.get("wait").getAsDouble() : 0);
	}

	private static JsonObject stop(JsonObject args) throws Exception {
		return game(() -> {
			if (!args.has("script")) {
				Psychomode.scripts().stopAll();
				return text("All scripts are stopped.", false);
			}
			Run run = Psychomode.scripts().byName(args.get("script").getAsString());
			if (run == null || !run.alive()) return text("That script is not running.", true);
			Psychomode.scripts().stop(run);
			return text(report(run), false);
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
