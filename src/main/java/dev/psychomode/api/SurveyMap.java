package dev.psychomode.api;

import java.util.Arrays;

/** A survey as text with one character for each column, to be read by an agent. It knows nothing of the game. */
public final class SurveyMap {
	private SurveyMap() {}

	/** The most characters, with all that is written round it: what the log of a script gives an agent at once is a little more. */
	public static final int ROOM = 15_000;
	/** For what stands above the map. */
	private static final int HEAD = 1_200;

	private static final String LEVELS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
	/** Water by its depth, and land that the levels don't reach. */
	private static final char SHALLOW = ',', MIDDLE = '-', DEEP = '~', LOWER = '<', HIGHER = '>';

	/** An area too large for one character for each column gets one for each 2 by 2, 3 by 3 and so on. */
	public static String draw(Survey s) {
		int side = Math.max(Integer.toString(s.minZ).length(), Integer.toString(s.minZ + s.depth - 1).length());
		int scale = 1;
		while ((long) (parts(s.width, scale) + side + 2) * (parts(s.depth, scale) + 1) > ROOM - HEAD) scale++;
		int columns = parts(s.width, scale), rows = parts(s.depth, scale);
		int[] levels = levels(s);
		char[][] map = new char[rows][columns];
		boolean empty = false, inside = false;
		for (int r = 0; r < rows; r++) for (int c = 0; c < columns; c++) {
			char m = map[r][c] = character(s, c * scale, r * scale, scale, levels[0], levels[1]);
			empty |= m == Survey.EMPTY;
			inside |= m == Survey.INSIDE;
		}
		StringBuilder out = new StringBuilder();
		out.append("x ").append(s.minX).append(" to ").append(s.minX + s.width - 1).append(" to the right, z ").append(s.minZ).append(" to ").append(s.minZ + s.depth - 1).append(" down, so north is up\n");
		if (scale == 1) out.append("each character is one column of blocks\n");
		else out.append("each character is ").append(scale).append(" x ").append(scale).append(" columns: ? if any of them is not loaded, or else # or = if anything is built, or else the\n")
			.append("deepest water, or else the highest land; survey a smaller area to see each column\n");
		land(out, levels[0], levels[1]);
		out.append(SHALLOW).append(" water 1 deep  ").append(MIDDLE).append(" 2 or 3  ").append(DEEP).append(" 4 and more  ").append(Survey.LAVA).append(" lava\n");
		out.append(Survey.BUILT).append(" built  ").append(Survey.BUILT_IN_WATER).append(" built in or over water  ").append(Survey.UNLOADED).append(" not loaded, may be anything");
		if (empty) out.append("  ").append(Survey.EMPTY).append(" no ground");
		if (inside) out.append("  ").append(Survey.INSIDE).append(" inside of the ground, not looked at");
		out.append('\n');
		ruler(out, s.minX, columns, scale, side);
		for (int r = 0; r < rows; r++) out.append(("%" + side + "d ").formatted(s.minZ + r * scale)).append(map[r]).append('\n');
		return out.toString();
	}

	private static int parts(int length, int scale) {
		return (length + scale - 1) / scale;
	}

	/** Says which height a few of the levels are, so that nobody has to count far. */
	private static void land(StringBuilder out, int lowest, int step) {
		out.append("land by the height one stands at:");
		for (char c : new char[] {'0', '9', 'a', 'k', 'z', 'A', 'Z'}) out.append(' ').append(c).append(" = y ").append(lowest + LEVELS.indexOf(c) * step).append(',');
		if (step > 1) out.append(" each ").append(step).append(" blocks high,");
		out.append(' ').append(LOWER).append(" lower, ").append(HIGHER).append(" higher\n");
	}

	/** Marks at every tenth character, each at the column it names. */
	private static void ruler(StringBuilder out, int minX, int columns, int scale, int side) {
		char[] line = new char[side + 1 + columns];
		Arrays.fill(line, ' ');
		for (int c = 0; c < columns; c++) {
			int x = minX + c * scale;
			if (Math.floorMod(Math.floorDiv(x, scale), 10) != 0) continue;
			String mark = "|" + x;
			if (c + mark.length() <= columns) mark.getChars(0, mark.length(), line, side + 1 + c);
		}
		out.append(new String(line).stripTrailing()).append('\n');
	}

	/** The height of the first level, and how many blocks each has. A few pits and peaks don't make all others coarse. */
	private static int[] levels(Survey s) {
		int[] land = new int[s.kinds.length];
		int n = 0;
		for (int i = 0; i < land.length; i++) if (s.kinds[i] == Survey.LAND) land[n++] = s.ground[i];
		if (n == 0) return new int[] {0, 1};
		Arrays.sort(land, 0, n);
		int low = land[0], high = land[n - 1];
		if (high - low >= LEVELS.length()) {
			low = land[n / 100];
			high = land[n - 1 - n / 100];
		}
		return new int[] {low, (high - low) / LEVELS.length() + 1};
	}

	private static char character(Survey s, int fromX, int fromZ, int scale, int lowest, int step) {
		boolean built = false, dry = false, lava = false, inside = false;
		int deep = 0, high = Survey.NONE;
		for (int z = fromZ; z < Math.min(fromZ + scale, s.depth); z++) for (int x = fromX; x < Math.min(fromX + scale, s.width); x++) {
			int i = z * s.width + x;
			switch (s.kinds[i]) {
				case Survey.UNLOADED -> { return Survey.UNLOADED; }
				case Survey.BUILT -> dry = true;
				case Survey.BUILT_IN_WATER -> built = true;
				// Without a bed it goes down to the end of the area.
				case Survey.WATER -> deep = Math.max(deep, s.bed[i] == Survey.NONE ? Integer.MAX_VALUE : s.water[i] - s.bed[i]);
				case Survey.LAVA -> lava = true;
				case Survey.INSIDE -> inside = true;
				default -> high = Math.max(high, s.ground[i]);
			}
		}
		if (dry) return Survey.BUILT;
		if (built) return Survey.BUILT_IN_WATER;
		if (lava) return Survey.LAVA;
		if (deep > 0) return deep == 1 ? SHALLOW : deep <= 3 ? MIDDLE : DEEP;
		if (inside) return Survey.INSIDE;
		if (high == Survey.NONE) return Survey.EMPTY;
		int level = Math.floorDiv(high - lowest, step);
		return level < 0 ? LOWER : level >= LEVELS.length() ? HIGHER : LEVELS.charAt(level);
	}
}
