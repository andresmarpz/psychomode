package dev.psychomode;

import net.minecraft.client.Minecraft;

import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * What agents want done on the client thread. The game does such work once a frame, and draws only 10 a second when it is
 * minimised or nobody has touched it for long, which is just when an agent plays. So it is done while the game waits for
 * its next frame too: only in the wait after a frame of the game's own loop, where no tick, no other work and no change of
 * the world is under way. The frames that the game draws while it loads or leaves a world are none of these.
 */
public final class Soon {
	private Soon() {}

	private static final Queue<Runnable> WORK = new ConcurrentLinkedQueue<>();
	private static boolean busy;
	/** The game's own loop draws a frame. */
	private static boolean loop;
	/** Frames under way: more than one when something in it draws another. */
	private static int frames;
	/** Scripts have something to go on with. */
	private static boolean wanted;
	/** They had their turn in this wait. */
	private static boolean turned;

	/** For any thread. The work must not throw. */
	public static void run(Runnable work) {
		WORK.add(work);
		// This does it with the next frame, and wakes the game where it waits for that.
		Minecraft.getInstance().execute(Soon::work);
	}

	private static void work() {
		if (busy) return;
		busy = true;
		try {
			for (Runnable r; (r = WORK.poll()) != null; ) r.run();
		} finally {
			busy = false;
		}
	}

	/** Scripts should go on, as one was started or got something. For the client thread only. */
	public static void turn() {
		wanted = true;
	}

	/** They did. */
	static void turned() {
		wanted = false;
	}

	/** The game's own loop begins to draw a frame, or has drawn it. */
	public static void loop(boolean begins) {
		loop = begins;
		turned = false;
		frames = 0;
	}

	/** Any frame begins or ends. */
	public static void frame(boolean begins) {
		frames += begins ? 1 : -1;
	}

	/** The game woke from its wait for the next frame. */
	public static void between() {
		if (!loop || frames != 1 || busy) return;
		work();
		// Once in each wait, however many agents call: with the frame's own turn that is the most it costs.
		if (!wanted || turned) return;
		turned = true;
		busy = true;
		try {
			Psychomode.between();
		} finally {
			busy = false;
		}
	}
}
