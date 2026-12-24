package dev.psychomode.dev;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * When a call of an agent passed each place on its way, and when a script heard of something: {@code TraceMixins} and
 * {@code psychomodeDev.mark} note it. Off until {@code psychomodeDev.trace(true)}; dev/bench/agent.mjs reads the file.
 */
public final class Trace {
	private Trace() {}

	private static final Queue<String> MARKS = new ConcurrentLinkedQueue<>();
	private static volatile boolean on;
	/** A script was started, and has not had its first turn. */
	private static boolean fresh;

	static void start() {
		MARKS.clear();
		fresh = false;
		on = true;
	}

	/** Lines with a time in nanoseconds and what it was. */
	static void stop(Path file) throws IOException {
		on = false;
		Files.write(file, MARKS);
		MARKS.clear();
	}

	/** Whether work is done between frames. */
	public static volatile boolean between = true;
	private static final java.util.Map<String, Integer> VISITS = new java.util.TreeMap<>();

	/** The methods of the game that are under way, with a note where the character is in no world. */
	public static void visit() {
		var mc = net.minecraft.client.Minecraft.getInstance();
		String from = StackWalker.getInstance().walk(all -> all.filter(f -> f.getClassName().startsWith("net.minecraft") && !f.getMethodName().contains("$"))
			.map(f -> f.getClassName().substring(f.getClassName().lastIndexOf('.') + 1) + "." + f.getMethodName()).collect(java.util.stream.Collectors.joining(" < ")));
		VISITS.merge(from + (mc.level == null ? ", no world" : mc.player == null ? ", no player" : ""), 1, Integer::sum);
	}

	static java.util.Map<String, Integer> visits() {
		var out = new java.util.TreeMap<>(VISITS);
		VISITS.clear();
		return out;
	}

	/** The most frames a second, or 0 for what the game wants. */
	public static volatile int frames;

	private static volatile long before;

	/** What the whole game had of the processors, to see whether something slow worked or waited. */
	public static void work(boolean done) {
		long now = ((com.sun.management.OperatingSystemMXBean) java.lang.management.ManagementFactory.getOperatingSystemMXBean()).getProcessCpuTime();
		if (done) mark("cost " + (now - before) / 1_000_000);
		before = now;
	}

	public static void mark(String what) {
		if (on) MARKS.add(System.nanoTime() + " " + what);
	}

	public static void started() {
		mark("started");
		fresh = true;
	}

	public static void pumps() {
		if (fresh) mark("runs");
		fresh = false;
	}
}