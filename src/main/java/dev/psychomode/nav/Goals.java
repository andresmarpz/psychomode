package dev.psychomode.nav;

import dev.psychomode.act.Placing;
import dev.psychomode.act.Sight;
import net.minecraft.client.player.LocalPlayer;
import it.unimi.dsi.fastutil.longs.Long2IntOpenHashMap;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.util.List;

/** The places a walk can end. */
public final class Goals {
	private Goals() {}

	/** What a block up and a block down cost at least: on foot, and for one who pillars up and digs down. */
	public record Slope(double up, double down) {
		public static final Slope WALK = new Slope(0.6, 0.3), WORK = new Slope(3.2, 1.2);
	}

	private static double between(int x, int y, int z, BlockPos to, Slope s) {
		int dx = Math.abs(x - to.getX()), dz = Math.abs(z - to.getZ()), dy = to.getY() - y;
		return Math.max(dx, dz) + 0.42 * Math.min(dx, dz) + (dy > 0 ? s.up * dy : -s.down * dy);
	}

	/** At least what getting there costs. */
	private static double nearest(int x, int y, int z, List<BlockPos> targets, Slope s) {
		double least = Double.MAX_VALUE;
		for (BlockPos p : targets) least = Math.min(least, between(x, y, z, p, s));
		return least;
	}

	/** How far it is at least once one of them is in reach. */
	private static double within(int x, int y, int z, List<BlockPos> targets, double reach, Slope s) {
		double least = Double.MAX_VALUE;
		for (BlockPos p : targets) {
			int dx = Math.max(0, Math.abs(x - p.getX()) - (int) reach), dz = Math.max(0, Math.abs(z - p.getZ()) - (int) reach);
			int dy = p.getY() - y, up = Math.max(0, dy - (int) reach - 1), down = Math.max(0, -dy - (int) reach + 1);
			least = Math.min(least, Math.max(dx, dz) + 0.42 * Math.min(dx, dz) + s.up * up + s.down * down);
		}
		return least;
	}

	/** Within {@code reach} blocks of one of them; 0 is in it, or beside it when nobody can stand there. */
	public static Planner.Goal near(List<BlockPos> targets, double reach, Slope slope) {
		return new Planner.Goal() {
			@Override
			public boolean reached(int x, int y, int z) {
				for (BlockPos p : targets) {
					double dx = x - p.getX(), dy = y - p.getY(), dz = z - p.getZ();
					if (dx * dx + dy * dy + dz * dz <= reach * reach + 1e-6) return true;
				}
				return false;
			}

			@Override
			public double distance(int x, int y, int z) {
				return Math.max(0, nearest(x, y, z, targets, slope) - reach * 1.42);
			}
		};
	}

	/** In a column, at any height. */
	public static Planner.Goal column(int tx, int tz, double reach) {
		return new Planner.Goal() {
			@Override
			public boolean reached(int x, int y, int z) {
				return Math.hypot(x - tx, z - tz) <= reach + 1e-6;
			}

			@Override
			public double distance(int x, int y, int z) {
				int dx = Math.abs(x - tx), dz = Math.abs(z - tz);
				return Math.max(0, Math.max(dx, dz) + 0.42 * Math.min(dx, dz) - reach * 1.42);
			}
		};
	}

	private static final double OFF = 0.12;
	/** How far past the middle of a block a sneaking body leans over its edge. */
	public static final double LEAN = 0.74;

	/** Where one of some blocks can be placed: from the middle of a cell, or leaning over the edge it ends at. */
	public static final class Spot implements Planner.Goal {
		private final LocalPlayer p;
		private final Terrain terrain;
		private final List<Placing.Want> wants;
		private final List<BlockPos> targets;
		/** Enough to tell the direction. */
		private final List<BlockPos> first;
		private final double reach;
		private final Slope slope;
		private BlockPos at;
		private Direction lean;

		public Spot(LocalPlayer p, Terrain terrain, List<Placing.Want> wants, Slope slope) {
			this.p = p;
			this.terrain = terrain;
			this.wants = wants;
			this.targets = wants.stream().map(Placing.Want::pos).toList();
			this.first = targets.subList(0, Math.min(24, targets.size()));
			this.reach = p.blockInteractionRange();
			this.slope = slope;
			int n = targets.size();
			beside = new int[n];
			next = new int[n][6];
			done = new int[n];
			near = new int[n];
			Long2IntOpenHashMap at = new Long2IntOpenHashMap();
			at.defaultReturnValue(-1);
			for (int i = 0; i < n; i++) at.putIfAbsent(targets.get(i).asLong(), i);
			for (int i = 0; i < n; i++) {
				BlockPos b = targets.get(i);
				if (!p.level().getBlockState(b).canBeReplaced()) beside[i] = THERE;
				for (Direction d : Direction.values()) {
					BlockPos on = b.relative(d);
					if (!p.level().getBlockState(on).canBeReplaced()) beside[i] |= 1 << d.ordinal();
					next[i][d.ordinal()] = at.get(on.asLong());
				}
			}
		}

		private static final int THERE = 64;
		/** Which sides of each block have something to click on now, and which of the others are there. */
		private final int[] beside;
		private final int[][] next;
		private final int[] done;
		private final int[] near;
		private int round;

		/** Whether an eye sees the side of the block over there that faces this one. */
		private static boolean faces(Direction d, BlockPos b, double x, double y, double z) {
			return switch (d) {
				case DOWN -> y > b.getY();
				case UP -> y < b.getY() + 1;
				case NORTH -> z > b.getZ();
				case SOUTH -> z < b.getZ() + 1;
				case WEST -> x > b.getX();
				case EAST -> x < b.getX() + 1;
			};
		}

		/** How many could be placed one after another from there, as each gives the next one a side to click on. */
		private int count(double ex, double ey, double ez, int x, int y, int z) {
			double far = (reach + 0.5) * (reach + 0.5);
			int n = 0, found = 0;
			for (int i = 0; i < beside.length; i++) {
				BlockPos b = targets.get(i);
				if (b.getX() == x && b.getZ() == z && (b.getY() == y || b.getY() == y + 1) || b.distToCenterSqr(ex, ey, ez) > far) continue;
				near[n++] = i;
			}
			round++;
			for (int pass = 0; pass < 5; pass++) {
				int before = found;
				for (int k = 0; k < n; k++) {
					int i = near[k];
					if (done[i] == round) continue;
					BlockPos b = targets.get(i);
					boolean can = (beside[i] & THERE) != 0;
					for (int d = 0; d < 6 && !can; d++) {
						can = ((beside[i] & 1 << d) != 0 || next[i][d] >= 0 && done[next[i][d]] == round) && faces(SIDES[d], b, ex, ey, ez);
					}
					if (!can) continue;
					done[i] = round;
					if (++found == MOST) return found;
				}
				if (found == before) break;
			}
			return found;
		}

		private static final Direction[] SIDES = Direction.values();
		private static final int MOST = 14;

		/** The block that can surely be placed at the end of the way. */
		private Placing.Want sure;

		public Placing.Want sure() {
			return sure;
		}

		/** Whether one can really be clicked on from there. */
		private boolean possible(Vec3 eye, BlockPos feet, BlockPos other) {
			double far = (reach + 0.7) * (reach + 0.7);
			int tried = 0;
			for (int i = 0; i < beside.length; i++) {
				BlockPos b = targets.get(i);
				if (beside[i] == 0 || b.equals(feet) || b.equals(feet.above()) || b.equals(other) || b.equals(other.above()) || b.distToCenterSqr(eye) > far) continue;
				boolean can = (beside[i] & THERE) != 0;
				for (int d = 0; d < 6 && !can; d++) can = (beside[i] & 1 << d) != 0 && faces(SIDES[d], b, eye.x, eye.y, eye.z);
				if (!can) continue;
				if (Placing.possible(p, eye, wants.get(i))) {
					sure = wants.get(i);
					return true;
				}
				if (++tried == 6) return false;
			}
			return false;
		}

		/** Which way to lean in the cell it ended in, or null. */
		public Direction lean() {
			return lean;
		}

		public BlockPos at() {
			return at;
		}

		@Override
		public boolean reached(int x, int y, int z) {
			BlockPos feet = new BlockPos(x, y, z);
			double floor = y + terrain.floor(x, y, z);
			if (possible(new Vec3(x + 0.5, floor + 1.62, z + 0.5), feet, feet)) {
				lean = null;
				at = feet;
				return true;
			}
			if (!terrain.grounded(x, y, z)) return false;
			for (Direction d : Direction.Plane.HORIZONTAL) {
				int nx = x + d.getStepX(), nz = z + d.getStepZ();
				if (terrain.stand(nx, y, nz) || !terrain.cell(nx, y, nz).open() || !terrain.cell(nx, y + 1, nz).open() || !room(x, floor, z, d)) continue;
				Vec3 eye = new Vec3(x + 0.5 + d.getStepX() * LEAN, floor + 1.27, z + 0.5 + d.getStepZ() * LEAN);
				if (possible(eye, feet, feet.relative(d))) {
					lean = d;
					at = feet;
					return true;
				}
			}
			return false;
		}

		/** Whether a sneaking body can lean out that far: a closed door in the cell itself may stand in between. */
		private boolean room(int x, double floor, int z, Direction d) {
			double half = p.getBbWidth() / 2, out = LEAN - 0.06;
			AABB body = new AABB(x + 0.5 - half, floor + 0.2, z + 0.5 - half, x + 0.5 + half, floor + 1.5, z + 0.5 + half);
			return p.level().noBlockCollision(p, body.expandTowards(d.getStepX() * out, 0, d.getStepZ() * out).deflate(1e-3));
		}

		@Override
		public double distance(int x, int y, int z) {
			return within(x, y, z, first, reach, slope);
		}

		@Override
		public int most() {
			return Math.min(MOST, targets.size());
		}

		@Override
		public int worth(int x, int y, int z) {
			// Over an edge it may reach one that it does not see from the middle.
			int n = count(x + 0.5, y + 1.62, z + 0.5, x, y, z);
			return n == 0 && within(x, y, z, first, reach, Slope.WALK) == 0 ? 1 : n;
		}
	}

	/**
	 * Where one of the blocks can be seen and touched. {@code digs}: a buried one is seen from the cell beside it, once
	 * the way there is dug.
	 */
	public static Planner.Goal touching(LocalPlayer p, Terrain terrain, List<BlockPos> targets, boolean digs, Slope slope) {
		double reach = p.blockInteractionRange() - 0.3;
		// A walk ends near the middle of a cell, not on it.
		double[][] around = {{0, 0}, {OFF, OFF}, {-OFF, OFF}, {OFF, -OFF}, {-OFF, -OFF}};
		return new Planner.Goal() {
			@Override
			public boolean reached(int x, int y, int z) {
				Vec3 eye = new Vec3(x + 0.5, y + terrain.floor(x, y, z) + 1.62, z + 0.5);
				for (BlockPos t : targets) {
					// Not from on top of it: breaking it would drop the player.
					if (t.getX() == x && t.getZ() == z && t.getY() == y - 1) continue;
					int side = Math.abs(t.getX() - x) + Math.abs(t.getZ() - z), up = t.getY() - y;
					if (digs && (side == 1 && (up == 0 || up == 1) || side == 0 && up == 2)) return true;
					if (t.distToCenterSqr(eye) > (reach + 0.7) * (reach + 0.7)) continue;
					boolean sees = true;
					for (int i = 0; i < around.length && sees; i++) {
						Vec3 from = eye.add(around[i][0], 0, around[i][1]);
						Vec3 at = Sight.onBlock(p, from, t, null, null);
						sees = at != null && at.distanceTo(from) <= reach;
					}
					if (sees) return true;
				}
				return false;
			}

			@Override
			public double distance(int x, int y, int z) {
				return within(x, y, z, targets, reach, slope);
			}
		};
	}
}
