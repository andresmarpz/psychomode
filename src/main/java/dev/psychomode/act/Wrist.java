package dev.psychomode.act;

/**
 * How a hand moves the view: it speeds up, goes no faster than a hand does, slows down earlier than it began and settles.
 * What it turns to may move or change at any time; the speed it has then is where it goes on from. Knows nothing of the
 * game. Angles are in degrees as the eye sees them, times in seconds.
 */
public final class Wrist {
	/** At a camera speed of {@link #USUAL}. A turn of 20 degrees takes about 0.17 s, one of 90 0.3 s, one of 180 0.42 s. */
	private static final double FASTEST = 720, STARTS = 8_000, BRAKES = 4_000, SETTLES = 20, USUAL = 24;
	/** How soon the speed follows, which rounds off where it begins to speed up or to slow down. */
	private static final double FOLLOWS = 80;
	/** So short that it moves the same however often the game draws. */
	private static final double STEP = 1 / 480.0;

	private double across;
	private double down;

	/** The way over some time towards what is that far away, as {across, down}. */
	public double[] towards(double dx, double dy, double dt, double cameraSpeed) {
		double s = cameraSpeed / USUAL, movedX = 0, movedY = 0;
		int n = Math.max(1, (int) Math.ceil(dt / STEP));
		for (int i = 0; i < n; i++) {
			double x = dx - movedX, y = dy - movedY, far = Math.hypot(x, y), speed = speed(far, s);
			push(far < 1e-9 ? 0 : x / far * speed, far < 1e-9 ? 0 : y / far * speed, STARTS * s * s, FOLLOWS * s, dt / n);
			movedX += across * dt / n;
			movedY += down * dt / n;
		}
		return new double[] {movedX, movedY};
	}

	/** The way over some time with nothing to turn to any more: it comes to rest, as a hand does. */
	public double[] rest(double dt, double cameraSpeed) {
		double s = cameraSpeed / USUAL, movedX = 0, movedY = 0;
		int n = Math.max(1, (int) Math.ceil(dt / STEP));
		for (int i = 0; i < n; i++) {
			push(0, 0, STARTS * s * s, FOLLOWS / 2 * s, dt / n);
			movedX += across * dt / n;
			movedY += down * dt / n;
		}
		if (speed() < 1) stop();
		return new double[] {movedX, movedY};
	}

	public void stop() {
		across = down = 0;
	}

	public double speed() {
		return Math.hypot(across, down);
	}

	/** How fast it may still be, that far from its end: so that it can brake in time, and settles over the last bit. */
	private static double speed(double far, double s) {
		double settles = SETTLES * s, brakes = BRAKES * s * s, last = brakes / (settles * settles);
		return far <= last ? far * settles : Math.min(FASTEST * s, Math.sqrt(2 * brakes * (far - last / 2)));
	}

	private void push(double toX, double toY, double most, double follows, double dt) {
		double x = (toX - across) * follows, y = (toY - down) * follows, a = Math.hypot(x, y), k = a > most ? most / a : 1;
		across += x * k * dt;
		down += y * k * dt;
	}
}
