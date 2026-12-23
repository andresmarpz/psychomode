package dev.psychomode.nav;

import dev.psychomode.nav.Terrain.Cell;
import dev.psychomode.nav.Terrain.Kind;
import it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.PriorityQueue;

/**
 * A* over block cells. Costs are in blocks walked. It walks (also diagonally), jumps up a block and over a gap, drops
 * without getting hurt, swims at the surface, climbs, opens doors, and when allowed digs, pillars and bridges. It
 * never goes near what hurts, never digs what would let water, lava or sand in, and never digs under its own feet.
 */
public final class Planner {
	public enum Move { WALK, JUMP, LEAP, FALL, SWIM, CLIMB, DOOR, DIG, PILLAR, BRIDGE }

	/** Where the feet go, how, and what to dig first, top first. */
	public record Step(int x, int y, int z, Move move, List<long[]> dig) {}

	/** Where to go: whether a cell will do, and at least how far it still is. */
	public interface Goal {
		boolean reached(int x, int y, int z);

		double distance(int x, int y, int z);

		/** How much can be done from a cell, at most {@link #most}; more is worth a longer way. */
		default int worth(int x, int y, int z) {
			return 1;
		}

		default int most() {
			return 1;
		}
	}

	/** @param complete whether it ends at the goal; otherwise it only gets closer, and more may load on the way */
	public record Path(List<Step> steps, boolean complete) {}

	/** Deeper costs half a heart a block. */
	private static final int SAFE_DROP = 3;
	private int deepest = SAFE_DROP;
	private static final int SOFT_DROP = 24;
	/** What it costs to come down on a field, which may trample it: rather a way round of so many blocks. */
	private static final double TRAMPLE = 30;
	private static final double TICKS_PER_BLOCK = 4;
	/** What a stop costs by itself, and how long to look for a better place than the first one, in nanoseconds. */
	private static final double STOP = 4;
	private static final long LOOK_ON = 60_000_000;
	private static final int[][] SIDES = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}};

	/** The world as it will be at the node that is expanded: with what its way digs and places before it. */
	private final class View implements Terrain {
		final Terrain world;
		final Long2ObjectOpenHashMap<Cell> changed = new Long2ObjectOpenHashMap<>();

		View(Terrain world) {
			this.world = world;
		}

		@Override
		public Cell cell(int x, int y, int z) {
			Cell now = changed.isEmpty() ? null : changed.get(key(x, y, z));
			return now != null ? now : world.cell(x, y, z);
		}

		@Override
		public boolean edge(int x, int y, int z, int dx, int dz) {
			return changed.containsKey(key(x, y - 1, z)) || world.edge(x, y, z, dx, dz);
		}

		@Override
		public boolean tender(int x, int y, int z) {
			return !changed.containsKey(key(x, y - 1, z)) && world.tender(x, y, z);
		}

		void at(Node n) {
			if (!changed.isEmpty()) changed.clear();
			// The last change comes first, and counts.
			for (Node w = n.worked; w != null; w = w.from.worked) {
				if (Math.abs(w.x - n.x) > NEAR || Math.abs(w.z - n.z) > NEAR) continue;
				if (w.move == Move.PILLAR || w.move == Move.BRIDGE) changed.putIfAbsent(key(w.x, w.y - 1, w.z), PLACED);
				for (long[] d : w.dig) {
					int x = (int) d[0], y = (int) d[1], z = (int) d[2];
					if (world.cell(x, y, z).open()) continue;
					changed.putIfAbsent(key(x, y, z), DUG);
					for (int k = 1; world.cell(x, y + k, z).falls(); k++) changed.putIfAbsent(key(x, y + k, z), DUG);
				}
			}
		}
	}

	private static final Cell DUG = new Cell(Kind.AIR, 0, -1, false), PLACED = new Cell(Kind.SOLID, 1, -1, false);
	/** How far from the feet a step looks, and digs. */
	private static final int NEAR = 4;

	private final View t;
	private final boolean dig;
	private final int blocks;
	private final int most;

	private static final class Node implements Comparable<Node> {
		final int x, y, z;
		double cost = Double.POSITIVE_INFINITY;
		double left;
		double total;
		Node from;
		Move move;
		List<long[]> dig = List.of();
		int used;
		/** The last node on the way here, or this one, where something is dug or placed; null when nothing is. */
		Node worked;
		boolean done;

		Node(int x, int y, int z) {
			this.x = x;
			this.y = y;
			this.z = z;
		}

		@Override
		public int compareTo(Node o) {
			return Double.compare(total, o.total);
		}
	}

	/** A place in the queue; a node found again on a cheaper way is queued again. */
	private record Entry(Node node, double cost, double total) implements Comparable<Entry> {
		@Override
		public int compareTo(Entry o) {
			return Double.compare(total, o.total);
		}
	}

	private final Long2ObjectOpenHashMap<Node> nodes = new Long2ObjectOpenHashMap<>();
	private final PriorityQueue<Entry> open = new PriorityQueue<>();
	private Goal goal;
	private boolean edge;

	/** @param blocks how many blocks it may place on the way */
	public Planner(Terrain terrain, boolean dig, int blocks, int most) {
		this.t = new View(terrain);
		this.dig = dig;
		this.blocks = blocks;
		this.most = most;
	}

	/** Lets it fall deeper than without getting hurt, when that saves a long way. */
	public Planner deepest(int blocks) {
		deepest = blocks;
		return this;
	}

	private static long key(int x, int y, int z) {
		return (x & 0x3FFFFFFL) << 38 | (z & 0x3FFFFFFL) << 12 | (y & 0xFFFL);
	}

	/** Rather puts no blocks of its own in these. */
	public Planner avoid(it.unimi.dsi.fastutil.longs.LongSet cells) {
		avoid = cells;
		return this;
	}

	private it.unimi.dsi.fastutil.longs.LongSet avoid;

	/** What a block costs more where something else belongs. */
	private double taken(int x, int y, int z) {
		return avoid != null && avoid.contains(net.minecraft.core.BlockPos.asLong(x, y, z)) ? 6 : 0;
	}

	/** The way, or null when there is none. */
	public Path find(int x, int y, int z, Goal goal) {
		this.goal = goal;
		Node start = new Node(x, y, z);
		start.cost = 0;
		start.left = goal.distance(x, y, z);
		nodes.put(key(x, y, z), start);
		open.add(new Entry(start, 0, start.left));
		Node nearest = start, best = null;
		double price = Double.MAX_VALUE;
		long until = 0;
		int seen = 0;
		while (!open.isEmpty() && seen < most) {
			Entry e = open.poll();
			Node n = e.node;
			if (n.done || e.cost > n.cost) continue;
			if (best != null && ((n.cost + STOP) / goal.most() >= price || System.nanoTime() > until)) break;
			n.done = true;
			seen++;
			int worth = goal.worth(n.x, n.y, n.z);
			if (worth > 0 && (n.cost + STOP) / worth < price && goal.reached(n.x, n.y, n.z)) {
				if (goal.most() <= 1) return new Path(steps(n), true);
				if (best == null) until = System.nanoTime() + LOOK_ON;
				best = n;
				price = (n.cost + STOP) / worth;
			}
			// Part of a way must not be work for nothing.
			if (n.left < nearest.left && n.worked == null) nearest = n;
			t.at(n);
			expand(n);
		}
		if (best != null) return new Path(steps(best), true);
		boolean more = !open.isEmpty() || edge;
		return more && nearest.left < start.left - 3 ? new Path(steps(nearest), false) : null;
	}

	private static List<Step> steps(Node end) {
		List<Step> out = new ArrayList<>();
		for (Node n = end; n.from != null; n = n.from) out.add(new Step(n.x, n.y, n.z, n.move, n.dig));
		Collections.reverse(out);
		return out;
	}

	private void go(Node from, int x, int y, int z, Move move, double cost, List<long[]> dig, int used) {
		long k = key(x, y, z);
		Node n = nodes.get(k);
		if (n == null) {
			n = new Node(x, y, z);
			n.left = goal.distance(x, y, z);
			nodes.put(k, n);
		}
		if (n.done) return;
		double total = from.cost + cost + danger(x, y, z) + (lands(from, move) && t.tender(x, y, z) ? TRAMPLE : 0);
		if (total >= n.cost) return;
		n.cost = total;
		n.from = from;
		n.move = move;
		n.dig = dig;
		n.used = from.used + used;
		n.worked = used > 0 || !dig.isEmpty() ? n : from.worked;
		// Greedy: a way a little longer, found several times sooner. More so where every block of air may be a way.
		open.add(new Entry(n, total, total + n.left * (blocks > 0 || this.dig ? 1.5 : 1.1)));
	}

	/** Whether a move ends with a fall of more than half a block. Who jumps out of water comes up higher than the bank. */
	private boolean lands(Node from, Move move) {
		return move == Move.LEAP || move == Move.FALL || move == Move.JUMP && t.cell(from.x, from.y, from.z).kind() == Kind.WATER;
	}

	private Cell c(int x, int y, int z) {
		Cell cell = t.cell(x, y, z);
		if (cell.kind() == Kind.UNKNOWN) edge = true;
		return cell;
	}

	/** Open for a body that is not swimming. */
	private boolean dry(int x, int y, int z) {
		Cell cell = c(x, y, z);
		return cell.open() && cell.kind() != Kind.WATER;
	}

	private void expand(Node n) {
		int x = n.x, y = n.y, z = n.z;
		Cell feet = c(x, y, z);
		boolean grounded = t.grounded(x, y, z);
		boolean swims = feet.kind() == Kind.WATER, climbs = feet.kind() == Kind.CLIMB;
		double floor = t.floor(x, y, z);
		boolean headroom = c(x, y + 2, z).open();
		boolean[] flat = new boolean[4];

		for (int i = 0; i < 4; i++) {
			int dx = SIDES[i][0], dz = SIDES[i][1], hx = x + dx, hz = z + dz;
			Cell side = c(hx, y, hz), sideHead = c(hx, y + 1, hz);
			boolean free = side.open() && sideHead.open() && sideHead.kind() != Kind.WATER;
			if (free && t.stand(hx, y, hz)) {
				double rise = t.floor(hx, y, hz) - floor;
				if (rise <= 1.2) {
					Move move = flat(side, sideHead, hx, y, hz);
					flat[i] = move == Move.WALK && !swims;
					go(n, hx, y, hz, rise > 0.6 ? Move.JUMP : move, price(move, side), List.of(), 0);
				}
			} else if (free) {
				if (side.kind() != Kind.WATER) fall(n, hx, y, hz);
				if (grounded && !swims) leap(n, dx, dz, headroom);
				if (grounded && n.used < blocks && side.kind() == Kind.AIR && c(hx, y - 1, hz).kind() == Kind.AIR && t.edge(x, y, z, dx, dz)) {
					go(n, hx, y, hz, Move.BRIDGE, 6 + taken(hx, y - 1, hz), List.of(), 1);
				}
			}
			if (!free && (grounded || swims || climbs) && headroom && t.stand(hx, y + 1, hz) && dry(hx, y + 1, hz)
				&& 1 + t.floor(hx, y + 1, hz) - (grounded ? floor : 0) <= 1.2) {
				go(n, hx, y + 1, hz, Move.JUMP, 1.6, List.of(), 0);
			}
			if (dig && !swims) tunnel(n, hx, hz, free, grounded, climbs, side);
		}
		if (dig && grounded && c(x, y - 1, z).solid()) down(n);
		// Corners may only be cut when both sides are free.
		for (int i = 0; i < 4; i++) {
			int k = (i + 1) & 3;
			if (!flat[i] || !flat[k]) continue;
			int hx = x + SIDES[i][0] + SIDES[k][0], hz = z + SIDES[i][1] + SIDES[k][1];
			Cell side = c(hx, y, hz), head = c(hx, y + 1, hz);
			if (t.stand(hx, y, hz) && flat(side, head, hx, y, hz) == Move.WALK && Math.abs(t.floor(hx, y, hz) - floor) <= 0.6) {
				go(n, hx, y, hz, Move.WALK, 1.42 * price(Move.WALK, side), List.of(), 0);
			}
		}

		Cell above = c(x, y + 1, z), below = c(x, y - 1, z);
		if (above.kind() == Kind.CLIMB && (climbs || grounded) && t.stand(x, y + 1, z)) go(n, x, y + 1, z, Move.CLIMB, 1.8, List.of(), 0);
		if (climbs && above.kind() != Kind.CLIMB && t.stand(x, y + 1, z)) go(n, x, y + 1, z, Move.CLIMB, 1.8, List.of(), 0);
		if (below.kind() == Kind.CLIMB && t.stand(x, y - 1, z)) go(n, x, y - 1, z, Move.CLIMB, 1.4, List.of(), 0);
		if (swims && above.kind() == Kind.WATER) go(n, x, y + 1, z, Move.SWIM, 1.2, List.of(), 0);
		// From a floor lower than this, as in a hopper or on a slab, no jump goes high enough to put a block under the feet.
		if (n.used < blocks && grounded && floor > -0.2 && feet.kind() == Kind.AIR && dry(x, y + 1, z)) {
			if (headroom) {
				go(n, x, y + 1, z, Move.PILLAR, 5 + taken(x, y, z), List.of(), 1);
			} else if (dig) {
				List<long[]> cells = List.of(new long[] {x, y + 2, z});
				double cost = digging(cells, true);
				if (cost > 0) go(n, x, y + 1, z, Move.PILLAR, 5 + cost + taken(x, y, z), cells, 1);
			}
		}
	}

	private Move flat(Cell feet, Cell head, int x, int y, int z) {
		if (feet.kind() == Kind.DOOR || head.kind() == Kind.DOOR) return Move.DOOR;
		return feet.kind() == Kind.WATER && !t.cell(x, y - 1, z).solid() ? Move.SWIM : Move.WALK;
	}

	private static double price(Move move, Cell feet) {
		return switch (move) {
			case DOOR -> 2.5;
			case SWIM -> 2.5;
			default -> feet.kind() == Kind.WATER ? 1.8 : 1;
		};
	}

	/** Off the edge, down to the first cell that holds a body. */
	private void fall(Node n, int x, int y, int z) {
		for (int d = 1; d <= SOFT_DROP; d++) {
			Cell land = c(x, y - d, z);
			if (t.stand(x, y - d, z)) {
				boolean soft = land.kind() == Kind.WATER;
				if (d <= deepest || soft) go(n, x, y - d, z, Move.FALL, 1 + 0.3 * d + (soft ? 1 : Math.max(0, d - SAFE_DROP) * 12), List.of(), 0);
				return;
			}
			if (!land.open() || land.kind() == Kind.WATER) return;
		}
	}

	/** Digs what it stands on, when it is known what holds the body then: the block below, or a floor not far down. */
	private void down(Node n) {
		List<long[]> floor = List.<long[]>of(new long[] {n.x, n.y - 1, n.z});
		if (c(n.x, n.y - 2, n.z).solid()) {
			dig(n, n.x, n.y - 1, n.z, 1, false, floor);
			return;
		}
		for (int d = 2; d <= SOFT_DROP; d++) {
			Cell land = c(n.x, n.y - d, n.z);
			if (!land.open()) return;
			if (land.kind() == Kind.WATER || c(n.x, n.y - d - 1, n.z).solid() || land.top() > 0) {
				if (d <= SAFE_DROP || land.kind() == Kind.WATER) dig(n, n.x, n.y - d, n.z, 1 + 0.3 * d, false, floor);
				return;
			}
		}
	}

	/** Over a gap of one block, to the same height or one lower. */
	private void leap(Node n, int dx, int dz, boolean headroom) {
		int x = n.x + dx, z = n.z + dz, tx = x + dx, tz = z + dz;
		if (!headroom || !c(x, n.y + 2, z).open() || !dry(tx, n.y, tz) || !c(tx, n.y + 1, tz).open() || !c(tx, n.y + 2, tz).open()) return;
		if (!t.stand(tx, n.y, tz) || !t.grounded(tx, n.y, tz)) return;
		boolean deep = deep(x, n.y, z);
		// Rather a block across than a jump over a drop that hurts.
		if (deep && n.used < blocks && c(x, n.y, z).kind() == Kind.AIR && c(x, n.y - 1, z).kind() == Kind.AIR) return;
		go(n, tx, n.y, tz, Move.LEAP, deep ? 12 : 4, List.of(), 0);
	}

	/** Whether falling there would hurt. */
	private boolean deep(int x, int y, int z) {
		for (int d = 1; d <= SAFE_DROP + 1; d++) {
			Cell below = c(x, y - d, z);
			if (below.kind() == Kind.WATER) return false;
			if (!below.open()) return below.kind() == Kind.LAVA;
		}
		return true;
	}

	private void tunnel(Node n, int hx, int hz, boolean free, boolean grounded, boolean climbs, Cell side) {
		int y = n.y;
		if (!free && (grounded || climbs) && c(hx, y - 1, hz).solid()) {
			dig(n, hx, y, hz, 1, false, List.of(new long[] {hx, y + 1, hz}, new long[] {hx, y, hz}));
		}
		if (grounded && side.solid()) {
			dig(n, hx, y + 1, hz, 1.6, true, List.of(new long[] {n.x, y + 2, n.z}, new long[] {hx, y + 2, hz}, new long[] {hx, y + 1, hz}));
		}
		if (grounded && c(hx, y - 2, hz).solid()) {
			dig(n, hx, y - 1, hz, 1.3, false, List.of(new long[] {hx, y + 1, hz}, new long[] {hx, y, hz}, new long[] {hx, y - 1, hz}));
		}
	}

	private void dig(Node n, int x, int y, int z, double walk, boolean overhead, List<long[]> cells) {
		double cost = digging(cells, overhead);
		if (cost > 0) go(n, x, y, z, Move.DIG, walk + cost, cells, 0);
	}

	/** What clearing cells costs; 0 when they are clear, -1 when it must not be done. */
	private double digging(List<long[]> cells, boolean overhead) {
		double cost = 0;
		for (int i = 0; i < cells.size(); i++) {
			int x = (int) cells.get(i)[0], y = (int) cells.get(i)[1], z = (int) cells.get(i)[2];
			Cell cell = c(x, y, z);
			if (cell.kind() == Kind.WATER || cell.kind() == Kind.LAVA) return -1;
			if (cell.open()) continue;
			if (cell.dig() < 0 || wet(x, y, z)) return -1;
			cost += 1 + cell.dig() / TICKS_PER_BLOCK;
			for (int k = 1; c(x, y + k, z).falls(); k++) {
				if (overhead && i == 0 || k > 3 || wet(x, y + k, z)) return -1;
				cost += 1 + c(x, y + k, z).dig() / TICKS_PER_BLOCK;
			}
		}
		return cost;
	}

	private boolean wet(int x, int y, int z) {
		return fluid(x, y + 1, z) || fluid(x + 1, y, z) || fluid(x - 1, y, z) || fluid(x, y, z + 1) || fluid(x, y, z - 1);
	}

	private boolean fluid(int x, int y, int z) {
		Kind k = c(x, y, z).kind();
		return k == Kind.WATER || k == Kind.LAVA;
	}

	/** What a cell costs more for what is next to it. */
	private double danger(int x, int y, int z) {
		double cost = bad(x, y - 1, z);
		for (int[] d : SIDES) cost += bad(x + d[0], y, z + d[1]) + bad(x + d[0], y - 1, z + d[1]) / 2;
		return cost;
	}

	private double bad(int x, int y, int z) {
		Kind k = t.cell(x, y, z).kind();
		return k == Kind.LAVA ? 6 : k == Kind.DANGER ? 2 : 0;
	}
}
