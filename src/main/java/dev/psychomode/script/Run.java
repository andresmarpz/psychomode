package dev.psychomode.script;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** A script that runs, or did. */
public final class Run {
	/** Blocks its walks have put down to stand on. */
	public final java.util.Set<net.minecraft.core.BlockPos> scaffolding = new java.util.LinkedHashSet<>();

	public enum State { RUNNING, PAUSED, WAITING, DONE, STOPPED, FAILED }

	/** Of the engine. */
	long id;
	public final String script;
	public final String name;
	public final boolean background;
	/** Whether it asks for the game's internals. */
	public final boolean internals;
	public final Map<String, Object> args;
	/** What runs, for who changes a part of it. */
	public String code;
	/** An agent started it. What becomes of the others the player sees. */
	public boolean agents;
	public final long started = System.currentTimeMillis();
	public long ended;
	/** What it says it does, and how far it is from 0 to 1, or below 0 when it does not say. */
	public String status = "";
	public double progress = -1;
	/** The script that waits for this one, and those this one waits for. They have the character together. */
	public final Run parent;
	final java.util.List<Run> children = new java.util.ArrayList<>();
	/** Runs when it has ended. */
	public Runnable then;
	/** What it returned, or its error. */
	public Object result;
	public String error;
	private State end;
	private boolean paused;
	private boolean held;

	/** Whether a line wakes an agent that waits for the script: not at all, now and then, or at once. */
	public enum News { NO, TOLD, URGENT }

	public record Line(long number, int level, String text, News news) {}

	private static final int LINES = 400;
	private final Deque<Line> log = new ArrayDeque<>();
	private long lines;

	Run(String script, String name, boolean background, boolean internals, Map<String, Object> args, Run parent) {
		this.script = script;
		this.name = name;
		this.background = background;
		this.internals = internals;
		this.args = args;
		this.parent = parent;
		if (parent != null) parent.children.add(this);
	}

	/** The one that nobody waits for: itself, or the first that called. */
	public Run root() {
		return parent == null ? this : parent.root();
	}

	/** Whether this is that script, or waits for it. */
	public boolean waitsFor(Run other) {
		for (Run r = other; r != null; r = r.parent) if (r == this) return true;
		return false;
	}

	public long id() {
		return id;
	}

	public State state() {
		return end != null ? end : paused ? State.PAUSED : held ? State.WAITING : State.RUNNING;
	}

	public boolean alive() {
		return end == null;
	}

	public boolean paused() {
		return paused;
	}

	/** Another script with a higher priority has the character. */
	public void hold(boolean held) {
		this.held = held;
		apply();
		children.forEach(c -> c.hold(held));
	}

	void pause(boolean paused) {
		this.paused = paused;
		apply();
		children.forEach(c -> c.pause(paused));
	}

	private void apply() {
		if (alive()) Engine.pause(id, paused || held);
	}

	void end(State state) {
		end = state;
		ended = System.currentTimeMillis();
		if (parent != null) parent.children.remove(this);
	}

	/** The error it ended with, by its name and without the places in the code. */
	public ScriptError failure() {
		String first = error.lines().findFirst().orElse("failed");
		Matcher named = Pattern.compile("(\\w+): (.*)").matcher(first);
		return named.matches() ? new ScriptError(named.group(1), named.group(2)) : new ScriptError(first);
	}

	public void log(int level, String text) {
		add(level, text, News.NO);
	}

	/** Something that wakes an agent; also told to the scripts that wait for this one, as agents may know only of those. */
	public void news(News news, String text) {
		add(0, text, news);
		for (Run r = parent; r != null; r = r.parent) r.add(0, script + ": " + text, news);
	}

	private synchronized void add(int level, String text, News news) {
		for (String line : text.split("\n", -1)) {
			if (log.size() == LINES) log.removeFirst();
			log.addLast(new Line(++lines, level, line.length() > 2000 ? line.substring(0, 2000) + "…" : line, news));
		}
	}

	/** The lines after one of a number. */
	public synchronized java.util.List<Line> log(long after) {
		return log.stream().filter(l -> l.number > after).toList();
	}
}
