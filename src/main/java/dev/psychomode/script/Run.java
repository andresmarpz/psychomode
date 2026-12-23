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
	/** What it returned, or its error: for people, and with the name and line as the engine gives them. */
	public Object result;
	public String error;
	public Map<?, ?> failure = Map.of();
	private State end;
	private boolean paused;
	private boolean held;

	/** A line of a script, or news: what an agent that waits for the script wants to know at once. */
	public enum Kind {
		LOG, WARNING, ERROR, ASKS, TELLS, DIED, CONTROLS;

		public boolean news() {
			return ordinal() > ERROR.ordinal();
		}
	}

	/** @param data what came with it, or null */
	public record Line(long number, Kind kind, String text, Object data) {}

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

	/** The error it ended with, for one that called it. */
	public ScriptError failure() {
		String text = String.valueOf(failure.containsKey("message") ? failure.get("message") : error).lines().findFirst().orElse("failed");
		Matcher named = NAMED.matcher(text);
		return named.matches() ? new ScriptError(named.group(1), named.group(2)) : new ScriptError(text);
	}

	private static final Pattern NAMED = Pattern.compile("(\\w+): (.*)");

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

	public void log(Kind kind, String text) {
		for (String line : text.split("\n", -1)) add(kind, line, null);
	}

	/** Tells an agent something, also one that waits for a script that waits for this one. */
	public void news(Kind kind, String text, Object data) {
		add(kind, text, data);
		for (Run r = parent; r != null; r = r.parent) r.add(kind, script + ": " + text, data);
	}

	private synchronized void add(Kind kind, String text, Object data) {
		if (log.size() == LINES) log.removeFirst();
		log.addLast(new Line(++lines, kind, text.length() > 2000 ? text.substring(0, 2000) + "…" : text, data));
	}

	/** The lines after one of a number. */
	public synchronized java.util.List<Line> log(long after) {
		return log.stream().filter(l -> l.number > after).toList();
	}
}
