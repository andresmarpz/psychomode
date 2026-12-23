package dev.psychomode.dev;

import net.minecraft.client.Minecraft;
import net.minecraft.server.MinecraftServer;

import java.util.concurrent.locks.LockSupport;

/** How fast a test game runs, and how often it draws. */
public final class Pace {
	private Pace() {}

	/** Pictures a second, enough for a screenshot; {@code -Dpsychomode.fps=0} draws as the game does. */
	private static final int FPS = Integer.getInteger("psychomode.fps", 5);
	private static long drawn;
	private static MinecraftServer server;
	private static int seen;
	private static long last;

	/** 1 is the usual 20 ticks a second. */
	public static double speed() {
		var level = Minecraft.getInstance().level;
		return level == null ? 1 : 50 / level.tickRateManager().millisecondsPerTick();
	}

	static void set(float speed) {
		var server = Minecraft.getInstance().getSingleplayerServer();
		if (server != null) server.execute(() -> server.tickRateManager().setTickRate(20 * speed));
	}

	/**
	 * How many ticks the player does now. At another speed than the usual one it does those the server has done, so that
	 * neither gets ahead when the machine is busy: what the world needs is then a matter of ticks, not of luck.
	 */
	public static int ticks(Minecraft mc, int usual) {
		MinecraftServer s = mc.getSingleplayerServer();
		long now = System.nanoTime();
		if (s == null || mc.level == null || mc.isPaused() || Math.abs(speed() - 1) < 0.01) {
			server = null;
			return usual;
		}
		int done = s.getTickCount();
		if (s != server || done - seen > 200) {
			server = s;
			seen = done - 1;
		}
		// A server that saves or loads may take long; one that stands still must not hold the game for ever.
		int ticks = done > seen ? Math.min(done - seen, 10) : now - last > 5e9 ? 1 : 0;
		if (ticks > 0) last = now;
		seen = Math.min(done, seen + ticks);
		return ticks;
	}

	/** Whether a frame is not drawn; it then waits a moment, a few times a tick, as the hands and head move between ticks. */
	public static boolean skips(Minecraft mc) {
		if (FPS <= 0 || mc.level == null || mc.gui.overlay() != null) return false;
		long now = System.nanoTime();
		if (now - drawn > 1_000_000_000L / FPS) {
			drawn = now;
			return false;
		}
		LockSupport.parkNanos((long) Math.min(8e6, 50e6 / speed() / 4));
		return true;
	}
}
