package dev.psychomode.api;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.psychomode.engine.ScriptError;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * What all scripts together remember of one world, and its file. The areas that the player marked are in it, so it is
 * never lost without a word. Knows nothing of the game.
 */
public final class Memory {
	/** How it began. All but {@link #KNOWN} mean that what the player marked may be missing, which they have to be told. */
	public enum Start {
		/** With what was kept, or in a world that is new. */
		KNOWN,
		/** The file was damaged, and is set aside. */
		BROKEN,
		/** Another world had this name before. */
		OTHER,
		/** The file is there but can't be opened, so it is left alone and nothing is kept. */
		CLOSED,
		/** There is nothing to know the world by the next time, so nothing is kept. */
		NOWHERE,
		/** A world in the local network, which has another address each time. */
		LAN
	}

	/**
	 * Which file a world has.
	 *
	 * @param base  the name of the world as a file name, or null when nothing tells which one it is
	 * @param own   what tells it from others of that name, or null
	 * @param older the file name without ending that it had when only its name counted, or null
	 */
	public record Where(String base, String own, String older, boolean lan) {}

	/** Letters in the file. With a million, a script that asked for everything held the game up for 40 to 70 ms. */
	public static final int LIMIT = 250_000;
	private static final long WAIT = 10;

	private static final Gson GSON = new GsonBuilder().serializeNulls().create();
	private static final ExecutorService WRITER = Executors.newSingleThreadExecutor(Thread.ofPlatform().daemon().name("Psychomode memory").factory());

	/** Null when nothing is kept. */
	private final Path file;
	private Start start = Start.KNOWN;
	/** The name of the damaged file that was set aside. */
	private String aside;
	private final TreeMap<String, Object> values = new TreeMap<>();
	/** The same as it is written, so that writing needs no more than to put it together. */
	private final TreeMap<String, String> texts = new TreeMap<>();
	private int size;
	private boolean unsaved;
	private int ticks;
	private Future<?> writing;
	/** Why the last write failed, or null when it did not. */
	private volatile String failure;
	private volatile int failures;

	private Memory(Path file) {
		this.file = file;
	}

	/** A text as a file name, which differs for different texts. */
	public static String fileName(String text) {
		return text.replaceAll("[^\\w\\-]", "_") + "_" + Integer.toHexString(text.hashCode());
	}

	public static Memory open(Path dir, Where where) {
		if (where.base == null) return without(Start.NOWHERE);
		Memory m = new Memory(dir.resolve(where.base + (where.own == null ? "" : "." + where.own) + ".json"));
		try {
			if (!Files.exists(m.file) && !m.adopt(dir, where)) {
				if (where.lan) m.start = Start.LAN;
				else if (m.hasOthers(dir, where)) m.start = Start.OTHER;
				// From now on this world is known, and is not told of again.
				m.unsaved = m.start != Start.KNOWN;
				return m;
			}
			m.read();
			return m;
		} catch (IOException | RuntimeException e) {
			return without(Start.CLOSED);
		}
	}

	private static Memory without(Start start) {
		Memory m = new Memory(null);
		m.start = start;
		return m;
	}

	/** Takes the file from when only the name counted; the first world of that name gets it. */
	private boolean adopt(Path dir, Where where) throws IOException {
		if (where.older == null) return false;
		Path older = dir.resolve(where.older + ".json");
		if (!Files.exists(older)) return false;
		// First the note, so that a stop in between does not make the next world of this name begin without a word.
		Files.writeString(dir.resolve(where.older + ".moved"), file.getFileName().toString());
		Files.move(older, file);
		return true;
	}

	private boolean hasOthers(Path dir, Where where) throws IOException {
		if (where.own == null || !Files.isDirectory(dir)) return false;
		if (where.older != null && Files.exists(dir.resolve(where.older + ".moved"))) return true;
		try (var all = Files.list(dir)) {
			return all.map(p -> p.getFileName().toString()).anyMatch(n -> n.startsWith(where.base + ".") && n.endsWith(".json"));
		}
	}

	private void read() throws IOException {
		try {
			// Far more than was ever written is not ours, and might not fit.
			if (Files.size(file) > 32L * LIMIT) throw new IllegalStateException("too large");
			Map<?, ?> all = GSON.fromJson(Files.readString(file), Map.class);
			if (all == null) throw new IllegalStateException("empty");
			all.forEach((k, v) -> put((String) k, v, GSON.toJson(v)));
		} catch (CharacterCodingException | RuntimeException | StackOverflowError e) {
			values.clear();
			texts.clear();
			size = 0;
			String name = file.getFileName() + ".broken-" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss-SSS"));
			Files.move(file, file.resolveSibling(name));
			aside = name;
			start = Start.BROKEN;
			unsaved = true;
		}
	}

	public Start start() {
		return start;
	}

	public String aside() {
		return aside;
	}

	/** Not to be changed. */
	public Map<String, Object> all() {
		return Collections.unmodifiableMap(values);
	}

	public Object get(String key, Object otherwise) {
		return values.getOrDefault(key, otherwise);
	}

	/** Without a value it is forgotten. When it is full, the chests and failures from longest ago go. */
	public void set(String key, Object value) {
		if (value == null) {
			if (!values.containsKey(key)) return;
			remove(key);
			unsaved = true;
			return;
		}
		String text;
		try {
			text = GSON.toJson(value);
		} catch (RuntimeException e) {
			throw new ScriptError("TypeError", "memory.set: \"" + key + "\" can't be kept: " + e.getMessage());
		}
		String before = texts.get(key);
		if (text.equals(before)) return;
		int more = cost(key, text) - (before == null ? 0 : cost(key, before));
		if (more > 0 && size + more > LIMIT) makeRoom(key, more);
		put(key, value, text);
		unsaved = true;
	}

	private void makeRoom(String key, int more) {
		List<String> seen = new ArrayList<>(values.keySet().stream().filter(k -> (k.startsWith("chest ") || k.startsWith(Failures.KEY)) && !k.equals(key)).toList());
		int most = seen.stream().mapToInt(k -> cost(k, texts.get(k))).sum();
		if (size - most + more > LIMIT) {
			throw new ScriptError("Full", "the memory of this world is full, and \"" + key + "\" is not in it: only chests and failures are dropped by themselves. Forget something with memory.set(key)");
		}
		seen.sort(Comparator.comparingDouble(this::seen));
		// Some more than needed, or the next one would have to look for the oldest again.
		for (String k : seen) {
			if (size + more <= LIMIT * 0.9) break;
			remove(k);
		}
	}

	/** When a chest was seen, or something failed. */
	double seen(String key) {
		return values.get(key) instanceof Map<?, ?> m && m.get(key.startsWith(Failures.KEY) ? "time" : "seen") instanceof Number n ? n.doubleValue() : 0;
	}

	private static int cost(String key, String text) {
		return key.length() + text.length() + 5;
	}

	private void put(String key, Object value, String text) {
		remove(key);
		values.put(key, value);
		texts.put(key, text);
		size += cost(key, text);
	}

	private void remove(String key) {
		values.remove(key);
		String text = texts.remove(key);
		if (text != null) size -= cost(key, text);
	}

	/** Begins to write what is new, at most once a second: jobs note many chests one after another. */
	public void tick() {
		again();
		if (!unsaved) ticks = 0;
		else if (++ticks >= 20) save();
	}

	/** What could not be written is still to be written. */
	private void again() {
		if (failure == null || !writing.isDone()) return;
		failure = null;
		unsaved = true;
	}

	private void save() {
		if (file == null || !unsaved || writing != null && !writing.isDone()) return;
		unsaved = false;
		ticks = 0;
		TreeMap<String, String> now = new TreeMap<>(texts);
		writing = WRITER.submit(() -> write(now));
	}

	/** Writes what is new, and waits until it is in the file. Gives why it is not, or null. */
	public String flush() {
		if (file == null) return null;
		try {
			// Windows may hold a file for a moment, as for a virus scanner.
			for (int i = 0; ; i++) {
				if (writing != null) writing.get(WAIT, TimeUnit.SECONDS);
				String why = failure;
				if (i > 3 || why == null && !unsaved) return why;
				if (why != null && i > 0) Thread.sleep(100);
				again();
				save();
			}
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			return e.toString();
		} catch (ExecutionException | TimeoutException e) {
			return e.toString();
		}
	}
	private void write(TreeMap<String, String> all) {
		StringBuilder out = new StringBuilder(LIMIT / 4).append('{');
		all.forEach((k, v) -> out.append(out.length() > 1 ? ",\n" : "\n").append(GSON.toJson(k)).append(':').append(v));
		try {
			Path part = file.resolveSibling(file.getFileName() + ".part");
			Files.createDirectories(file.getParent());
			try (FileChannel to = FileChannel.open(part, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING)) {
				ByteBuffer bytes = StandardCharsets.UTF_8.encode(out.append("\n}\n").toString());
				while (bytes.hasRemaining()) to.write(bytes);
				// On the disk before it takes the place of the old one, or a power cut leaves an empty file.
				to.force(true);
			}
			Files.move(part, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
			failures = 0;
		} catch (IOException | RuntimeException e) {
			failures++;
			failure = e.toString();
		}
	}

	/** How often in a row it could not be written. */
	public int failures() {
		return failures;
	}
}
