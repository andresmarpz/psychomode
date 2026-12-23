package dev.psychomode.dev;

import dev.psychomode.Psychomode;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;

/**
 * Writes down each time the server of the test world stood still for more than half a second. The game itself tells of it
 * from 2 s on, and at most every 15 s. What the server's thread worked and the garbage collector took meanwhile tells a
 * slow tick from a computer that had no time for it.
 */
final class Ticks {
	private Ticks() {}

	private static final long STILL = 500;
	private static long last, worked, collected;

	static void watch() {
		// Making or loading a world takes long, and is no stall.
		ServerLifecycleEvents.SERVER_STARTED.register(s -> last = 0);
		ServerTickEvents.START_SERVER_TICK.register(s -> {
			long now = System.nanoTime(), work = ManagementFactory.getThreadMXBean().getCurrentThreadCpuTime(), gc = collected();
			long ms = (now - last) / 1_000_000;
			if (last != 0 && ms > STILL) Psychomode.LOG.warn("the server stood still for {} ms: it worked {} ms, garbage collection took {} ms", ms, (work - worked) / 1_000_000, gc - collected);
			last = now;
			worked = work;
			collected = gc;
		});
	}

	private static long collected() {
		long ms = 0;
		for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) ms += b.getCollectionTime();
		return ms;
	}
}