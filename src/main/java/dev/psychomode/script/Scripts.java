package dev.psychomode.script;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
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
import java.util.stream.Stream;

/** The scripts folder, and what runs. For the client thread only. */
public final class Scripts implements Engine.Host {
	private final Path dir;
	private final Map<Long, Run> alive = new LinkedHashMap<>();
	/** The last run of each script, alive or not. */
	private final Map<String, Run> last = new LinkedHashMap<>();
	private boolean paused;
	private String broken;

	public Scripts(Path dir) {
		this.dir = dir;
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

	public List<ScriptFile> files() {
		List<ScriptFile> out = new ArrayList<>();
		try (Stream<Path> all = Files.walk(dir, 4)) {
			for (Path p : all.filter(p -> p.toString().matches(".*(?<!\\.d)\\.(ts|js)$")).toList()) {
				String name = dir.relativize(p).toString().replace('\\', '/');
				long time = Files.getLastModifiedTime(p).toMillis();
				Object[] cached = parsed.get(name);
				if (cached == null || (long) cached[0] != time) parsed.put(name, cached = new Object[] {time, ScriptFile.parse(name, Files.readString(p))});
				ScriptFile f = (ScriptFile) cached[1];
				if (!f.library()) out.add(f);
			}
		} catch (IOException | java.io.UncheckedIOException e) {
			Psychomode.LOG.warn("the scripts folder could not be read", e);
		}
		out.sort(Comparator.comparing(f -> f.name().toLowerCase()));
		return out;
	}

	public ScriptFile find(String name) {
		String id = ScriptFile.id(name);
		for (ScriptFile f : files()) if (f.id().equalsIgnoreCase(id) || f.name().equalsIgnoreCase(name)) return f;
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

	public Run start(String name, Map<String, Object> args) {
		ScriptFile f = find(name);
		if (f == null) throw new ScriptError("NoScript", "there is no script " + name + "; there are " + String.join(", ", files().stream().map(ScriptFile::id).toList()));
		try {
			return start(f, Files.readString(dir.resolve(f.file())), f.args(Config.get().params.get(f.id()), args));
		} catch (IOException e) {
			throw new ScriptError("could not read " + f.file() + ": " + e.getMessage());
		}
	}

	/** Runs code that is in no file. */
	public Run start(String name, String code, Map<String, Object> args) {
		ScriptFile f = ScriptFile.parse(name + ".ts", code);
		return start(f, code, f.args(null, args));
	}

	private Run start(ScriptFile f, String code, Map<String, Object> args) {
		if (broken != null) throw new ScriptError(broken);
		if (Minecraft.getInstance().level == null) throw new ScriptError("NoWorld", "scripts run in a world; join one first");
		if (f.internals()) Internals.allow(f.name(), true);
		Run old = last.get(f.id());
		if (old != null) stop(old);
		Run run = new Run(f.id(), f.name(), f.background(), f.internals(), args);
		run.id = Engine.start(f.file(), code, args);
		alive.put(run.id, run);
		last.remove(f.id());
		last.put(f.id(), run);
		if (paused && !run.background) resume();
		return run;
	}

	public void stop(Run run) {
		if (!run.alive()) return;
		run.end(Run.State.STOPPED);
		alive.remove(run.id);
		Engine.stop(run.id);
		Psychomode.body().forget(run);
		Psychomode.forget(run);
	}

	public void stopAll() {
		List.copyOf(alive.values()).forEach(this::stop);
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

	public Run byName(String name) {
		for (Run r : last.values()) if (r.script.equalsIgnoreCase(ScriptFile.id(name)) || r.name.equalsIgnoreCase(name)) return r;
		return null;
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
	}

	public void resume() {
		if (!paused) return;
		paused = false;
		for (Run r : alive.values()) if (!r.background) r.pause(false);
		Psychomode.body().pause(false);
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
		if (!ok) {
			run.error = describe(value);
			run.log(2, run.error);
			Psychomode.LOG.warn("[{}] {}", run.name, run.error);
			Psychomode.toast(run.name, run.error.lines().findFirst().orElse("failed"));
		}
		Psychomode.body().forget(run);
		Psychomode.forget(run);
		if (alive.isEmpty() && paused) resume();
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
