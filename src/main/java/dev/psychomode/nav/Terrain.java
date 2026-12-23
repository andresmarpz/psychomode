package dev.psychomode.nav;

/** The world as the planner sees it. */
public interface Terrain {
	/** What a body can do with a cell. */
	enum Kind {
		/** Empty, and a block can be put there. */
		AIR,
		/** Nothing in the way, but no block can be put there: a torch, a rail, an open trapdoor. */
		OPEN,
		WATER,
		CLIMB,
		/** A door or gate that opens by hand. */
		DOOR,
		/** Holds a body on top. */
		SOLID,
		/** In the way, and not to be stood on: a fence, a wall. */
		WALL,
		LAVA,
		/** Hurts or holds. */
		DANGER,
		/** Not loaded. */
		UNKNOWN;
	}

	/**
	 * @param top   where feet rest: the height of the block for SOLID; more than 0 for a thin floor in an open cell
	 * @param dig   ticks to break it, or -1 when it must stay
	 * @param falls whether it falls like sand
	 */
	record Cell(Kind kind, float top, float dig, boolean falls) {
		static final Cell NOTHING = new Cell(Kind.UNKNOWN, 0, -1, false);

		public boolean open() {
			return kind.ordinal() <= Kind.DOOR.ordinal();
		}

		public boolean solid() {
			return kind == Kind.SOLID;
		}
	}

	Cell cell(int x, int y, int z);

	/** Whether a body can rest with its feet in a cell. */
	default boolean stand(int x, int y, int z) {
		Cell feet = cell(x, y, z);
		if (!feet.open()) return false;
		Cell head = cell(x, y + 1, z);
		if (!head.open() || head.kind == Kind.WATER) return false;
		return feet.top > 0 || feet.kind == Kind.WATER || feet.kind == Kind.CLIMB || cell(x, y - 1, z).solid();
	}

	/** Whether it rests there on something hard. */
	default boolean grounded(int x, int y, int z) {
		return cell(x, y, z).top > 0 || cell(x, y - 1, z).solid();
	}

	/**
	 * Whether the floor under a cell is as high as a block at that side. From a slab or the low side of a stair a body that
	 * leans out is where the next block would go.
	 */
	default boolean edge(int x, int y, int z, int dx, int dz) {
		return true;
	}

	/** Whether what is under a cell breaks when a body comes down on it, as farmland does. */
	default boolean tender(int x, int y, int z) {
		return false;
	}

	/** The height of the floor in a cell, relative to the cell's bottom: -0.5 on a slab below it. */
	default double floor(int x, int y, int z) {
		Cell feet = cell(x, y, z);
		if (feet.top > 0) return feet.top;
		Cell below = cell(x, y - 1, z);
		return below.solid() ? below.top - 1 : 0;
	}
}
