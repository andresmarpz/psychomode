package dev.psychomode.act;

/**
 * Tells a server that is late from one that refuses. It sends its time every 20 of its own ticks, in order with all else:
 * once a few of those came, what it did about something asked before them came too.
 */
public final class Server {
	private static int clocks;

	private Server() {}

	/** Its time has come. */
	public static void clock() {
		clocks++;
	}

	/** This moment, for {@link #answered}. */
	static int now() {
		return clocks;
	}

	/** Whether it has gone on for 40 ticks since then. One time may have been on its way already. */
	static boolean answered(int since) {
		return clocks - since > 2;
	}
}
