package dev.psychomode.agent;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.script.Run;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.stream.Collectors;

/**
 * What wakes an agent when none is waiting. Each message costs the player a turn of a model, so there are few: what
 * comes together goes out together, to one watch only, and nothing that an agent has learned of meanwhile.
 */
public final class Wake {
	public enum Kind {
		QUESTION, DEATH, FAILED, STUCK, FINISHED;

		/** These have places of their own among the messages, which scripts that keep failing can't take. */
		boolean urgent() {
			return this == QUESTION || this == DEATH;
		}

		String id() {
			return name().toLowerCase(java.util.Locale.ROOT);
		}
	}

	/** Of this game. */
	public static final Wake GAME = new Wake(System::currentTimeMillis);

	/** Something happened in this game. While the player has it turned off nothing is even noted. */
	public static void tell(Kind kind, String script, String text, Object of) {
		if (on()) GAME.happened(kind, script, text, of);
	}

	private static boolean on() {
		return Config.get().agents && Config.get().wake;
	}

	/** The character died while a script of an agent had it. When the player plays, they know. */
	public static void died(String where) {
		if (Psychomode.scripts().paused()) return;
		Psychomode.scripts().alive().stream().filter(r -> r.agents).findFirst().ifPresent(r -> tell(Kind.DEATH, r.name, "the character died at " + where, r));
	}

	/** So long a script has to run for its end to be worth a turn, in milliseconds. */
	public static long worth = 2 * 60_000;

	/** A script of an agent has failed. */
	public static void failed(Run run) {
		if (on()) GAME.happened(Kind.FAILED, run.name, run.error, run, run.ended - run.started >= worth);
	}

	/** A script of an agent has ended well. */
	public static void ended(Run run) {
		GAME.well(run.name);
		if (run.ended - run.started >= worth) tell(Kind.FINISHED, run.name, "after " + (run.ended - run.started) / 1000 + " s: " + Report.tree(run.result), run);
	}

	/** Waits up to so many seconds for something to tell a watch. */
	static JsonObject await(JsonObject params) throws InterruptedException {
		Set<Kind> kinds = java.util.EnumSet.noneOf(Kind.class);
		if (params.get("kinds") instanceof JsonArray some) {
			for (Kind k : Kind.values()) if (some.contains(new com.google.gson.JsonPrimitive(k.id()))) kinds.add(k);
		} else kinds = java.util.EnumSet.allOf(Kind.class);
		String cursor = params.get("cursor") instanceof com.google.gson.JsonPrimitive c ? c.getAsString() : null;
		long until = System.nanoTime() + (long) (Math.clamp(params.get("wait").getAsDouble(), 0, 60) * 1e9);
		while (true) {
			JsonObject got = GAME.take(params.get("watch").getAsString(), kinds, cursor);
			if (got.has("event") || System.nanoTime() >= until) return got;
			// From now on it means the now of the first look.
			cursor = got.get("cursor").getAsString();
			Thread.sleep(200);
		}
	}

	private static final long SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
	/** The most messages, over all watches, and how many of them only questions and deaths get. */
	static final int A_MINUTE = 3, AN_HOUR = 20, KEPT_A_MINUTE = 1, KEPT_AN_HOUR = 5;
	/** So long an agent has to learn of something by itself. */
	static final long GRACE = 4 * SECOND;
	/** A watch that asked for nothing so long is gone, and one that got something and did not come back has not got it. */
	static final long GONE = 30 * SECOND, LOST = 10 * SECOND;
	private static final int KEPT = 200, AT_ONCE = 20, TEXT = 500;

	private static final class Event {
		final long number, at;
		final Kind kind;
		final String script, text;
		/** What it is about, to find it again. */
		final Object of;
		int times = 1;
		boolean done;
		/** It has woken an agent. */
		boolean sent;
		/** The watch that has it, but did not say so yet. */
		String given;
		long givenAt;

		Event(long number, long at, Kind kind, String script, String text, Object of) {
			this.number = number;
			this.at = at;
			this.kind = kind;
			this.script = script;
			this.text = text;
			this.of = of;
		}
	}

	private static final class Watch {
		Set<Kind> kinds;
		long after, seen;
	}

	private final LongSupplier clock;
	/** Of this start of the game: the numbers begin anew with each. */
	private final String game;
	private final Deque<Event> events = new ArrayDeque<>();
	private final Map<String, Watch> watches = new LinkedHashMap<>();
	private final Deque<Long> sent = new ArrayDeque<>();
	/** The last failure of each script. */
	private final Map<String, Event> failures = new HashMap<>();
	private long last;

	public Wake(LongSupplier clock) {
		this.clock = clock;
		this.game = Long.toString(clock.getAsLong(), 36);
	}

	/** @param script or null, when it is about none */
	public synchronized void happened(Kind kind, String script, String text, Object of) {
		happened(kind, script, text, of, false);
	}

	/** @param worth whether it counts even when the same has woken an agent before */
	public synchronized void happened(Kind kind, String script, String text, Object of, boolean worth) {
		long now = clock.getAsLong();
		String cut = text.length() > TEXT ? text.substring(0, TEXT) + "…" : text;
		if (kind == Kind.FAILED) {
			// One that still waits to go out takes the same failure in. One that has woken an agent stands for the next
			// ones too, or an agent that only tries again would start others without end. But what an agent learned of
			// by itself says nothing of the next time, when none may be there.
			Event before = failures.get(script);
			if (before != null && before.text.equals(cut) && now - before.at < HOUR && (!before.done || before.sent && !worth)) {
				before.times++;
				return;
			}
		}
		Event e = new Event(++last, now, kind, script, cut, of);
		if (kind == Kind.FAILED) failures.put(script, e);
		events.addLast(e);
		if (events.size() > KEPT) events.removeFirst();
	}

	/** A script ended well, so when it fails again that is something new. */
	public synchronized void well(String script) {
		failures.remove(script);
	}

	/** An agent knows of it, or it does not matter any more. */
	public synchronized void known(Object of) {
		for (Event e : events) if (of.equals(e.of)) e.done = true;
	}

	/** Forgets what has not gone out. */
	public synchronized void clear() {
		events.forEach(e -> e.done = true);
		failures.clear();
	}

	/**
	 * What a watch gets now, and where it goes on. What it was given before counts as received when it asks from there.
	 *
	 * @param cursor where the watch is, or null for now
	 */
	public synchronized JsonObject take(String name, Set<Kind> kinds, String cursor) {
		long now = clock.getAsLong();
		watches.values().removeIf(w -> now - w.seen > GONE);
		Watch watch = watches.computeIfAbsent(name, n -> new Watch());
		watch.seen = now;
		watch.kinds = kinds;
		watch.after = after(cursor);
		for (Event e : events) {
			if (e.given == null) continue;
			if (e.given.equals(name)) {
				if (e.number <= watch.after) e.done = e.sent = true;
				e.given = null;
			} else if (now - e.givenAt > LOST) e.given = null;
		}
		List<Event> due = events.stream().filter(e -> !e.done && e.given == null && e.number > watch.after && now - e.at >= GRACE && now - e.at < HOUR && first(e) == watch).toList();
		JsonObject out = new JsonObject();
		if (!due.isEmpty() && room(now, due.stream().anyMatch(e -> e.kind.urgent()))) {
			sent.addLast(now);
			for (Event e : due) {
				e.given = name;
				e.givenAt = now;
			}
			out.addProperty("cursor", cursor(due.getLast().number));
			out.add("event", message(due));
		} else out.addProperty("cursor", cursor(watch.after));
		return out;
	}

	/** The one that has been there longest, of those that want it. */
	private Watch first(Event e) {
		for (Watch w : watches.values()) if (w.kinds.contains(e.kind) && w.after < e.number) return w;
		return null;
	}

	private boolean room(long now, boolean urgent) {
		while (!sent.isEmpty() && now - sent.getFirst() >= HOUR) sent.removeFirst();
		long minute = sent.stream().filter(t -> now - t < MINUTE).count();
		return minute < A_MINUTE - (urgent ? 0 : KEPT_A_MINUTE) && sent.size() < AN_HOUR - (urgent ? 0 : KEPT_AN_HOUR);
	}

	private String cursor(long number) {
		return game + ":" + number;
	}

	private long after(String cursor) {
		if (cursor == null) return last;
		int colon = cursor.indexOf(':');
		// To one from an earlier start of the game all that this one has is new.
		if (colon < 0 || !cursor.substring(0, colon).equals(game)) return 0;
		try {
			return Math.min(Long.parseLong(cursor.substring(colon + 1)), last);
		} catch (NumberFormatException e) {
			return 0;
		}
	}

	private JsonObject message(List<Event> due) {
		List<Event> told = new ArrayList<>(due);
		Map<Kind, Integer> out = new EnumMap<>(Kind.class);
		// The oldest give way, but no question or death to anything else.
		for (boolean urgent : new boolean[] {false, true}) {
			for (Iterator<Event> i = told.iterator(); told.size() > AT_ONCE && i.hasNext(); ) {
				Event e = i.next();
				if (e.kind.urgent() != urgent) continue;
				i.remove();
				out.merge(e.kind, 1, Integer::sum);
			}
		}
		JsonArray list = new JsonArray();
		for (Event e : told) {
			JsonObject o = new JsonObject();
			o.addProperty("number", e.number);
			o.addProperty("kind", e.kind.id());
			o.addProperty("time", Instant.ofEpochMilli(e.at).toString());
			if (e.script != null) o.addProperty("script", e.script);
			o.addProperty("text", e.text);
			if (e.times > 1) o.addProperty("times", e.times);
			list.add(o);
		}
		JsonObject data = new JsonObject();
		// Shown to the player. Only kinds and names of scripts: a text could be anyone's.
		data.addProperty("description", told.stream().map(e -> e.kind.id() + (e.script == null ? "" : ": " + e.script)).distinct().collect(Collectors.joining(", ")));
		data.add("events", list);
		if (!out.isEmpty()) {
			JsonObject left = new JsonObject();
			out.forEach((kind, n) -> left.addProperty(kind.id(), n));
			data.add("left_out", left);
		}
		JsonObject message = new JsonObject();
		message.addProperty("eventId", cursor(due.getLast().number));
		message.addProperty("timestamp", Instant.ofEpochMilli(due.getLast().at).toString());
		message.add("data", data);
		return message;
	}
}
