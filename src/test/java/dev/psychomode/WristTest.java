package dev.psychomode;

import dev.psychomode.act.Wrist;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The view moves as a hand would move it, at any frame rate. */
class WristTest {
	private static final double USUAL = 24;

	/** Turns by an angle and notes the highest speed, the highest change of it within a 60th of a second, and the time. */
	private record Turn(double fastest, double jump, double seconds, double past) {}

	private static Turn turn(double degrees, int fps) {
		Wrist w = new Wrist();
		double at = 0, fastest = 0, jump = 0, past = 0, before = 0, seconds = -1;
		for (int i = 0; i < fps * 2; i++) {
			double moved = w.towards(degrees - at, 0, 1.0 / fps, USUAL)[0], speed = moved * fps;
			at += moved;
			fastest = Math.max(fastest, Math.abs(speed));
			jump = Math.max(jump, Math.abs(speed - before) * fps / 60);
			before = speed;
			past = Math.max(past, at - degrees);
			if (seconds < 0 && Math.abs(degrees - at) < 0.5) seconds = (i + 1.0) / fps;
		}
		assertEquals(degrees, at, 0.01);
		return new Turn(fastest, jump, seconds, past);
	}

	@Test
	void aWideTurnNeitherWhipsNorTakesLong() {
		for (double degrees : new double[] {5, 20, 45, 90, 180}) {
			Turn t = turn(degrees, 60);
			assertTrue(t.fastest <= 721, degrees + ": " + t);
			assertTrue(t.jump <= 140, degrees + ": " + t);
			assertTrue(t.past < 0.3, degrees + ": " + t);
			assertTrue(t.seconds < 0.45, degrees + ": " + t);
		}
	}

	@Test
	void aWiderTurnTakesLonger() {
		assertTrue(turn(10, 60).seconds < turn(60, 60).seconds && turn(60, 60).seconds < turn(180, 60).seconds);
	}

	@Test
	void itMovesTheSameAtAnyFrameRate() {
		for (int fps : new int[] {30, 144, 240}) {
			assertEquals(turn(90, 60).seconds, turn(90, fps).seconds, 0.035, fps + " fps");
			assertEquals(turn(90, 60).fastest, turn(90, fps).fastest, 40, fps + " fps");
		}
	}

	@Test
	void aNewAimGoesOnFromTheSpeedItHas() {
		Wrist w = new Wrist();
		double before = 0;
		for (int i = 0; i < 6; i++) before = w.towards(90, 0, 1 / 60.0, USUAL)[0] * 60;
		// Now it is to go back.
		double after = w.towards(-90, 0, 1 / 60.0, USUAL)[0] * 60;
		assertTrue(before > 300 && after > 0 && before - after <= 140, before + " " + after);
	}

	@Test
	void withNothingToTurnToItComesToRest() {
		Wrist w = new Wrist();
		double speed = 0, most = 0, far = 0;
		for (int i = 0; i < 6; i++) speed = w.towards(120, 0, 1 / 60.0, USUAL)[0] * 60;
		for (int i = 0; i < 30; i++) {
			double moved = w.rest(1 / 60.0, USUAL)[0];
			far += moved;
			most = Math.max(most, speed - moved * 60);
			speed = moved * 60;
		}
		assertEquals(0, w.speed());
		assertTrue(most <= 140 && far > 1 && far < 60, most + " " + far);
	}

	@Test
	void itGoesStraightThere() {
		Wrist w = new Wrist();
		double x = 0, y = 0;
		for (int i = 0; i < 60; i++) {
			double[] moved = w.towards(80 - x, 20 - y, 1 / 60.0, USUAL);
			x += moved[0];
			y += moved[1];
			assertEquals(x / 4, y, 0.01);
		}
	}
}
