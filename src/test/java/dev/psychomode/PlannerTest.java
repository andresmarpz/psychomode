package dev.psychomode;

import dev.psychomode.nav.Planner;
import dev.psychomode.nav.Planner.Move;
import dev.psychomode.nav.Terrain;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class PlannerTest {
	/** Air over a floor at y 0, on a plate from -20 to 20; everything else is a hole. */
	private static final class Flat implements Terrain {
		final Map<List<Integer>, Cell> cells = new HashMap<>();
		/** From this x on the floor is farmland. */
		int field = Integer.MAX_VALUE;

		@Override
		public boolean tender(int x, int y, int z) {
			return x >= field && y == 1;
		}

		static Cell cell(Kind kind) {
			return new Cell(kind, kind == Kind.SOLID ? 1 : 0, kind == Kind.SOLID ? 10 : -1, false);
		}

		Flat set(int x, int y, int z, Kind kind) {
			cells.put(List.of(x, y, z), cell(kind));
			return this;
		}

		Flat wall(int x, int height, Kind kind) {
			for (int z = -20; z <= 20; z++) for (int y = 1; y <= height; y++) set(x, y, z, kind);
			return this;
		}

		@Override
		public Cell cell(int x, int y, int z) {
			Cell c = cells.get(List.of(x, y, z));
			if (c != null) return c;
			return cell(y == 0 && Math.abs(x) <= 20 && Math.abs(z) <= 20 ? Kind.SOLID : Kind.AIR);
		}
	}

	private static Planner.Goal at(int gx, int gy, int gz) {
		return new Planner.Goal() {
			@Override
			public boolean reached(int x, int y, int z) {
				return x == gx && y == gy && z == gz;
			}

			@Override
			public double distance(int x, int y, int z) {
				int dx = Math.abs(x - gx), dz = Math.abs(z - gz);
				return Math.max(dx, dz) + 0.42 * Math.min(dx, dz);
			}
		};
	}

	private static Planner.Path find(Terrain t, boolean dig, int blocks, int x, int y, int z) {
		return new Planner(t, dig, blocks, 50_000).find(0, 1, 0, at(x, y, z));
	}

	private static boolean uses(Planner.Path p, Move move) {
		return p.steps().stream().anyMatch(s -> s.move() == move);
	}

	@Test
	void walksStraight() {
		Planner.Path p = find(new Flat(), false, 0, 8, 1, 0);
		assertTrue(p.complete());
		assertEquals(8, p.steps().size());
		assertTrue(p.steps().stream().allMatch(s -> s.move() == Move.WALK && s.z() == 0));
	}

	@Test
	void jumpsUpOneBlockButNotTwo() {
		assertTrue(uses(find(new Flat().wall(3, 1, Terrain.Kind.SOLID), false, 0, 8, 1, 0), Move.JUMP));
		assertNull(find(new Flat().wall(3, 2, Terrain.Kind.SOLID), false, 0, 8, 1, 0));
	}

	@Test
	void goesRoundADitchRatherThanComeDownOnAField() {
		Flat t = new Flat();
		for (int z = -5; z <= 5; z++) t.set(3, 0, z, Terrain.Kind.WATER).set(3, -1, z, Terrain.Kind.SOLID);
		assertTrue(find(t, false, 0, 8, 1, 0).steps().stream().anyMatch(s -> s.move() != Move.WALK));
		t.field = 4;
		Planner.Path p = find(t, false, 0, 8, 1, 0);
		assertTrue(p.complete());
		assertTrue(p.steps().stream().allMatch(s -> s.move() == Move.WALK));
		// With no way round it still gets there.
		for (int z = -20; z <= 20; z++) t.set(3, 0, z, Terrain.Kind.WATER).set(3, -1, z, Terrain.Kind.SOLID);
		assertTrue(find(t, false, 0, 8, 1, 0).complete());
	}

	@Test
	void doesNotJumpFences() {
		assertNull(find(new Flat().wall(3, 1, Terrain.Kind.WALL), false, 0, 8, 1, 0));
	}

	@Test
	void takesTheDoor() {
		Flat t = new Flat().wall(3, 3, Terrain.Kind.SOLID).set(3, 1, 5, Terrain.Kind.DOOR).set(3, 2, 5, Terrain.Kind.DOOR);
		Planner.Path p = find(t, false, 0, 8, 1, 0);
		assertTrue(p.complete());
		assertTrue(p.steps().stream().anyMatch(s -> s.x() == 3 && s.z() == 5));
	}

	@Test
	void digsOnlyWhenAllowed() {
		Planner.Path p = find(new Flat().wall(3, 3, Terrain.Kind.SOLID), true, 0, 8, 1, 0);
		assertTrue(p.complete());
		assertTrue(p.steps().stream().anyMatch(s -> !s.dig().isEmpty()));
	}

	/** On a plate in the air, with walls around it that can't be dug. */
	private static Flat plate(int height) {
		Flat t = new Flat();
		for (int x = -2; x <= 2; x++) for (int z = -2; z <= 2; z++) {
			boolean rim = Math.abs(x) == 2 || Math.abs(z) == 2;
			t.set(x, height, z, Terrain.Kind.SOLID);
			for (int y = height + 1; rim && y <= height + 3; y++) t.set(x, y, z, Terrain.Kind.WALL);
		}
		return t;
	}

	@Test
	void digsThroughAThinFloorOnlyWhenTheFallIsShort() {
		Planner.Path p = new Planner(plate(3), true, 0, 50_000).find(0, 4, 0, at(0, 1, 0));
		assertNotNull(p);
		assertEquals(1, p.steps().size());
		assertEquals(3, p.steps().getFirst().dig().getFirst()[1]);
		assertNull(new Planner(plate(4), true, 0, 50_000).find(0, 5, 0, at(0, 1, 0)));
		assertNotNull(new Planner(plate(9).set(0, 1, 0, Terrain.Kind.WATER), true, 0, 50_000).find(0, 10, 0, at(0, 1, 0)));
		assertNull(new Planner(plate(3).set(0, 1, 0, Terrain.Kind.LAVA), true, 0, 50_000).find(0, 4, 0, at(0, 1, 0)));
	}

	@Test
	void pillarsOnlyWithBlocks() {
		Flat t = new Flat().set(2, 4, 0, Terrain.Kind.SOLID);
		assertNull(find(t, false, 0, 2, 5, 0));
		Planner.Path p = find(t, false, 16, 2, 5, 0);
		assertTrue(p.complete());
		assertTrue(uses(p, Move.PILLAR));
	}

	@Test
	void doesNotPillarOutOfAHopper() {
		Flat t = new Flat().set(0, 3, 1, Terrain.Kind.SOLID);
		t.cells.put(List.of(0, 0, 0), new Terrain.Cell(Terrain.Kind.SOLID, 0.6875f, 10, false));
		Planner.Path p = find(t, false, 16, 0, 4, 1);
		assertTrue(p.complete());
		assertTrue(p.steps().getFirst().move() != Move.PILLAR);
	}

	@Test
	void goesAroundLavaAndNeverIntoIt() {
		Flat t = new Flat();
		for (int z = -20; z <= 6; z++) for (int x = 3; x <= 9; x++) t.set(x, 0, z, Terrain.Kind.LAVA);
		Planner.Path p = find(t, false, 0, 12, 1, 0);
		assertTrue(p.complete());
		assertTrue(p.steps().stream().noneMatch(s -> t.cell(s.x(), s.y() - 1, s.z()).kind() == Terrain.Kind.LAVA));
	}

	@Test
	void leapsAGap() {
		Flat t = new Flat();
		for (int z = -20; z <= 20; z++) for (int y = -40; y <= 0; y++) t.set(4, y, z, Terrain.Kind.AIR);
		Planner.Path p = find(t, false, 0, 8, 1, 0);
		assertTrue(p.complete());
		assertTrue(uses(p, Move.LEAP));
	}

	@Test
	void isQuick() {
		Flat t = new Flat().wall(3, 2, Terrain.Kind.SOLID);
		long start = System.nanoTime();
		find(t, false, 0, 8, 1, 0);
		assertTrue(System.nanoTime() - start < 2_000_000_000L);
	}
}
