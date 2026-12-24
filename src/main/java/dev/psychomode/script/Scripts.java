package dev.psychomode.script;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.Safely;
import dev.psychomode.agent.Wake;
import dev.psychomode.api.Api;
import dev.psychomode.api.Internals;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import net.minecraft.client.Minecraft;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/** The scripts folder, and what runs. For the client thread only. */
public final class Scripts implements Engine.Host {
	private final Path dir;
	private final Checked checked;
	private final Map<Long, Run> alive = new LinkedHashMap<>();
	/** The last run of each script, alive or not. */
	private final Map<String, Run> last = new LinkedHashMap<>();
	private boolean paused;
	private String broken;

	public Scripts(Path dir) {
		this.dir = dir;
		checked = new Checked(dir);
	}

	public Path dir() {
		return dir;
	}

	public void load(Path natives) {
		try {
			Files.createDirectories(dir);
			Engine.load(this, Api.table(), dir, natives);
		} catch (Exception | LinkageError e) {
			broken = "The script engine did not start: " + e.getMessage();
			Psychomode.LOG.error("the script engine did not start", e);
		}
	}

	/** Why no script can run, or null. */
	public String broken() {
		return broken;
	}

	// ---------- files ----------

	private final Map<String, Object[]> parsed = new java.util.HashMap<>();

	/** The scripts that can be run. */
	public List<ScriptFile> files() {
		return read().stream().filter(f -> !f.library()).toList();
	}

	/** The code of a script or library, or null when there is none of that name. */
	public String code(String name) throws IOException {
		for (ScriptFile f : read()) if (f.id().equalsIgnoreCase(ScriptFile.id(name))) return ScriptFile.read(dir.resolve(f.file()));
		return null;
	}

	/** The code of those that are only for others to import, by file. */
	public Map<String, String> libraries() throws IOException {
		Map<String, String> out = new LinkedHashMap<>();
		for (ScriptFile f : read()) if (f.library()) out.put(f.file(), ScriptFile.read(dir.resolve(f.file())));
		return out;
	}

	private List<ScriptFile> read() {
		List<ScriptFile> out = new ArrayList<>();
		try (Stream<Path> all = Files.walk(dir, 4)) {
			for (Path p : all.filter(p -> p.toString().matches(".*(?<!\\.d)\\.(ts|js)$")).toList()) {
				String name = dir.relativize(p).toString().replace('\\', '/');
				long time = Files.getLastModifiedTime(p).toMillis();
				Object[] cached = parsed.get(name);
				if (cached == null || (long) cached[0] != time) parsed.put(name, cached = new Object[] {time, ScriptFile.parse(name, ScriptFile.read(p))});
				out.add((ScriptFile) cached[1]);
			}
		} catch (IOException | java.io.UncheckedIOException e) {
			Psychomode.LOG.warn("the scripts folder could not be read", e);
		}
		out.sort(Comparator.comparing(f -> f.name().toLowerCase()));
		return out;
	}

	/** By its file, or else by its title, which a copy of it has too. */
	public ScriptFile find(String name) {
		String id = ScriptFile.id(name);
		List<ScriptFile> all = files();
		for (ScriptFile f : all) if (f.id().equalsIgnoreCase(id)) return f;
		for (ScriptFile f : all) if (f.name().equalsIgnoreCase(name)) return f;
		return null;
	}

	/** Writes a script file. The name may have folders, but stays inside the scripts folder. */
	public Path save(String name, String code) throws IOException {
		String file = name.matches(".*\\.(ts|js)$") ? name : name + ".ts";
		Path target = dir.resolve(file).normalize();
		if (!target.startsWith(dir) || !file.matches("[\\w\\-./ ]+")) throw new IOException("bad script name: " + name);
		Files.createDirectories(target.getParent());
		Files.writeString(target, code);
		return target;
	}

	// ---------- running ----------

	/** Runs a script for the player, who gives it the controls by that. */
	public Run start(String name, Map<String, Object> args) {
		Run run = launch(name, args, null);
		if (!run.background) resume();
		return run;
	}

	/** Runs a script for another one, or for an agent: it waits while the player has the controls. */
	public Run launch(String name, Map<String, Object> args, Run parent) {
		ScriptFile f = find(name);
		if (f == null) throw new ScriptError("NoScript", "there is no script " + name + "; there are " + String.join(", ", files().stream().map(ScriptFile::id).toList()));
		try {
			String code = ScriptFile.read(dir.resolve(f.file()));
			Run run = launch(f, code, f.args(Config.get().params.get(f.id()), args), parent);
			// Someone wrote it and wants it to run, so errors are only told. One that another script calls may be called often.
			if (parent == null) CHECKER.execute(() -> {
				String errors = check(f, code, args);
				if (!errors.isEmpty()) run.log(1, "This may be wrong in " + f.file() + ":\n" + errors);
			});
			return run;
		} catch (IOException e) {
			throw new ScriptError("could not read " + f.file() + ": " + e.getMessage());
		}
	}

	private static final ExecutorService CHECKER = Executors.newSingleThreadExecutor(r -> {
		Thread t = new Thread(r, "Psychomode checker");
		t.setDaemon(true);
		return t;
	});

	/** The type errors of a script by its name and code, or an empty text. For any thread but the client's. */
	public String check(String name, String code, Map<String, Object> args) {
		return check(ScriptFile.parse(name.matches(".*\\.(ts|js)$") ? name : name + ".ts", code), code, args);
	}

	private String check(ScriptFile f, String code, Map<String, Object> args) {
		String types = f.types(args);
		String errors = f.file().endsWith(".js") ? "" : checked.errors(f.file(), code, types, () -> Engine.check(dir, f.file(), code, types));
		if (errors == null) Psychomode.LOG.warn("the types in {} could not be checked", f.file());
		return errors == null ? "" : errors;
	}

	/** Runs code that is in no file, for an agent. */
	public Run launch(String name, String code, Map<String, Object> args) {
		ScriptFile f = ScriptFile.parse(name + ".ts", code);
		return launch(f, code, f.args(null, args), null);
	}

	private Run launch(ScriptFile f, String code, Map<String, Object> args, Run parent) {
		if (broken != null) throw new ScriptError(broken);
		if (Minecraft.getInstance().level == null) throw new ScriptError("NoWorld", "scripts run in a world; join one first");
		if (f.internals()) Internals.allow(f.name(), true);
		for (Run r = parent; r != null; r = r.parent) if (r.script.equals(f.id())) throw new ScriptError(f.name() + " waits for this script, so it can't be called by it");
		dev.psychomode.act.Recipes.load(Minecraft.getInstance().player);
		Run old = last.get(f.id());
		if (old != null) stop(old);
		Run run = new Run(f.id(), f.name(), f.background(), f.internals(), args, parent);
		run.id = Engine.start(f.file(), code, args);
		alive.put(run.id, run);
		last.remove(f.id());
		last.put(f.id(), run);
		if (paused && !run.background) run.pause(true);
		if (parent != null && parent.state() == Run.State.WAITING) run.hold(true);
		return run;
	}

	public void stop(Run run) {
		if (!run.alive()) return;
		run.end(Run.State.STOPPED);
		alive.remove(run.id);
		// Whatever the engine says, the script lets go of the character.
		Safely.run("stopping a script", () -> Engine.stop(run.id));
		ended(run);
	}

	private void ended(Run run) {
		List.copyOf(run.children).forEach(this::stop);
		Psychomode.body().forget(run);
		Psychomode.forget(run);
		if (run.then != null) run.then.run();
		if (alive.isEmpty() && paused) resume();
	}

	public void stopAll() {
		for (Run run : List.copyOf(alive.values())) Safely.run("stopping " + run.name, () -> stop(run));
		paused = false;
		Psychomode.body().pause(false);
	}

	public Collection<Run> alive() {
		return alive.values();
	}

	/** The runs to show: alive ones, and each script's last one. */
	public Collection<Run> all() {
		return last.values();
	}

	public Run last(String script) {
		return last.get(script);
	}

	/** The last run of a script: by its file, or else by its title, of which one that still runs comes first. */
	public Run byName(String name) {
		String id = ScriptFile.id(name);
		for (Run r : last.values()) if (r.script.equalsIgnoreCase(id)) return r;
		Run found = null;
		for (Run r : last.values()) if (r.name.equalsIgnoreCase(name) && (found == null || r.alive() || !found.alive())) found = r;
		return found;
	}

	public void pause(Run run, boolean paused) {
		run.pause(paused);
	}

	/** Something runs that should go on when the window is not in front. */
	public boolean working() {
		return !paused && !alive.isEmpty();
	}

	// ---------- who has the controls ----------

	public boolean paused() {
		return paused;
	}

	/** The player takes the controls. Background scripts go on, but the character is the player's. */
	public void takeOver() {
		if (paused) return;
		paused = true;
		Psychomode.body().pause(true);
		for (Run r : alive.values()) if (!r.background) r.pause(true);
		news("the player has taken the controls");
	}

	public void resume() {
		if (!paused) return;
		paused = false;
		for (Run r : alive.values()) if (!r.background) r.pause(false);
		Psychomode.body().pause(false);
		news("the player has given the controls back");
	}

	/** Something that whoever waits for any of the scripts wants to know. */
	public void news(String text) {
		for (Run r : alive.values()) if (r.parent == null) r.news(Run.News.URGENT, text);
	}

	/** Sends an event to one script. New options are checked as they are at its start. */
	public void send(Run run, String type, Object value) {
		if (!run.alive()) throw new ScriptError(run.name + " is not running");
		if (type.equals("retarget")) {
			if (!(value instanceof Map<?, ?> to) || to.isEmpty()) throw new ScriptError("TypeError", "retarget takes new values for the options, such as { \"count\": 64 }");
			ScriptFile f = find(run.script);
			if (f != null) value = f.some(to);
		}
		if (Engine.event(run.id, type, value) == 0) throw new ScriptError(run.name + " does not listen for \"" + type + "\"");
	}

	// ---------- what the engine asks ----------

	@Override
	public Object call(long script, int function, long call, List<Object> args) {
		Run run = alive.get(script);
		if (run == null) throw new ScriptError("Stopped", "this script was stopped");
		return Api.call(function, run, call, args);
	}

	@Override
	public void cancel(long call) {
		Psychomode.body().cancel(call);
		Api.cancel(call);
	}

	@Override
	public void log(long script, int level, String text) {
		Run run = alive.get(script);
		if (run == null) return;
		run.log(level, text);
		if (level > 0) Psychomode.LOG.warn("[{}] {}", run.name, text);
		else Psychomode.LOG.info("[{}] {}", run.name, text);
	}

	@Override
	public void exit(long script, boolean ok, Object value) {
		Run run = alive.remove(script);
		if (run == null) return;
		run.result = Internals.readable(run, value);
		run.end(ok ? Run.State.DONE : Run.State.FAILED);
		if (ok && run.agents) Wake.ended(run);
		if (!ok) {
			run.error = describe(value);
			run.log(2, run.error);
			Psychomode.LOG.warn("[{}] {}", run.name, run.error);
			if (run.agents) Wake.failed(run);
			// Whoever ran code that is in no file, or called a script, gets the error themselves.
			if (run.parent == null && find(run.script) != null) Psychomode.toast(run.name, run.error.lines().findFirst().orElse("failed"));
		}
		ended(run);
	}

	@Override
	public String text(long script, long object) {
		return Internals.text(alive.get(script), object);
	}

	private static String describe(Object error) {
		if (!(error instanceof Map<?, ?> e)) return String.valueOf(error);
		StringBuilder s = new StringBuilder(String.valueOf(e.get("message")));
		if (e.get("line") instanceof Double line && line > 0) s.append(" (line ").append(line.intValue()).append(')');
		if (e.get("suggestions") instanceof List<?> tips) for (Object tip : tips) s.append('\n').append(tip);
		return s.toString();
	}
}
