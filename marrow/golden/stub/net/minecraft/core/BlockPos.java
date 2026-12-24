package net.minecraft.core;

/** The one method of the game that the original Planner calls, so that it compiles and runs without the game. */
public final class BlockPos {
	private BlockPos() {}

	public static long asLong(int x, int y, int z) {
		return (x & 0x3FFFFFFL) << 38 | (z & 0x3FFFFFFL) << 12 | (y & 0xFFFL);
	}
}
