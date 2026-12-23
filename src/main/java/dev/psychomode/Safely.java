package dev.psychomode;

import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;

/**
 * Runs what the mod does for itself, with no script around it to get an error. One that got out there would end the
 * player's game. For the client's thread; knows nothing of the game.
 */
public final class Safely {
	private Safely() {}

	private static final Set<String> TOLD = new HashSet<>();

	/** Gives whether it went well. The same thing is logged once for each world, as it may go wrong again each tick. */
	public static boolean run(String what, Runnable work) {
		try {
			work.run();
			return true;
		} catch (RuntimeException | StackOverflowError | LinkageError e) {
			if (TOLD.add(what)) LoggerFactory.getLogger("Psychomode").error("{} went wrong; it is told only once for each world", what, e);
			return false;
		}
	}

	/** Another world: what goes wrong is told again. */
	public static void begin() {
		TOLD.clear();
	}
}