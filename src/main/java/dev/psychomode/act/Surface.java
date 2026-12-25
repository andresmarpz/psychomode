package dev.psychomode.act;

import dev.psychomode.Psychomode;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.tags.FluidTags;
import net.minecraft.util.Mth;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Gets the character to air when holding jump is not enough: under a deck, round a wall. In good time it takes the
 * character from whatever runs, swims to the nearest water with air above it, breathes, and gives it back. Where there
 * is no such water it does nothing. It breaks nothing: whether to is the player's choice.
 */
final class Surface {
	/** Ticks of air for each block of the way, and what is kept besides: a swim takes less than this. */
	private static final int PER_BLOCK = 10;
	private static final int TO_SPARE = 90;
	/** Cells looked at in one search. */
	private static final int CELLS = 4000;
	/** The head goes before all an action looks at. */
	private final Action head = new Action(Action.HEAD) {
		@Override
		protected boolean tick(LocalPlayer p) {
			return true;
		}
	};
	/** The cells to swim through, the last one with air above; null when it is not at it. */
	private List<BlockPos> way;
	private int next;
	private LocalPlayer of;
	private int looked;
	/** Where it was when it last got on, and when. */
	private Vec3 was;
	private int since;
	/** How often a swim got nowhere, and where the last time; then one more try when air runs out. */
	private int stuck;
	private Vec3 stuckAt;
	private boolean lastTried;
	private boolean rising;
	private boolean said;

	/** One tick. Whether it has the character: then nothing else may press a key. */
	boolean tick(LocalPlayer p, Body body) {
		int air = p.getAirSupply(), full = p.getMaxAirSupply(), now = p.tickCount;
		// Jumping at the rim of an opening can lift it out of the water for a moment, which is not yet a full breath.
		boolean dry = !p.isInWater() && (way == null || p.onGround());
		if (p != of || p.isDeadOrDying() || dry || way == null && air >= full) {
			stop(body.camera);
			of = p;
			said = false;
			stuck = 0;
			lastTried = false;
			looked = now - 20;
			if (p.isDeadOrDying() || dry) return false;
		}
		// Somewhere else the way may be open.
		if (stuck > 0 && p.position().distanceTo(stuckAt) > 2) {
			stuck = 0;
			lastTried = false;
		}
		if (way == null) {
			boolean last = stuck > 2 && !lastTried && air < full / 6;
			if (!p.isUnderWater() || air >= full * 9 / 10 || stuck > 2 && !last || now - looked < 20) return false;
			looked = now;
			List<BlockPos> found = search(p);
			if (found == null) {
				if (air < full / 3 && !said) {
					said = true;
					Psychomode.LOG.warn("no way to air from {}", p.blockPosition().toShortString());
				}
				return false;
			}
			// Straight up, holding jump does it from half a breath on: it steps in only late, so that work goes on.
			BlockPos first = found.getFirst();
			boolean straight = found.stream().allMatch(c -> c.getX() == first.getX() && c.getZ() == first.getZ());
			if (air >= Math.max(full / 3, found.size() * PER_BLOCK + (straight ? 0 : TO_SPARE))) return false;
			if (last) lastTried = true;
			Psychomode.LOG.info("to air: {} cells from {} to {}, with {} air", found.size(), found.getFirst().toShortString(), found.getLast().toShortString(), air);
			way = found;
			next = 0;
			was = p.position();
			since = now;
		}
		if (body.ownMenu(p)) Menus.close(p);
		if (air >= full - 4) {
			Psychomode.LOG.info("to air: breathed at {}", p.blockPosition().toShortString());
			stop(body.camera);
			return false;
		}
		if (!p.isUnderWater()) {
			// Its eyes are in the air: it stays until the lungs are full.
			since = now;
			body.keys.jump();
			return true;
		}
		if (p.position().distanceTo(was) > 0.5) {
			was = p.position();
			since = now;
		} else if (now - since > 30) {
			Psychomode.LOG.info("to air: no way on at {} towards {}, with {} air", p.position(), way.get(next).toShortString(), air);
			stuck++;
			stuckAt = p.position();
			stop(body.camera);
			return false;
		}
		swim(p, body);
		return true;
	}

	/** Nothing of it stays. */
	void stop(Camera camera) {
		way = null;
		camera.free(head);
	}

	private void swim(LocalPlayer p, Body body) {
		// The farthest cell that it can swim to in a straight line, so that it cuts corners as a player does.
		for (int i = way.size() - 1; i > next; i--) {
			if (!clear(p, at(way.get(i)))) continue;
			next = i;
			break;
		}
		Vec3 to = at(way.get(next));
		double dx = to.x - p.getX(), dy = to.y - p.getY(), dz = to.z - p.getZ(), far = Math.hypot(dx, dz);
		if (far < 0.25 && Math.abs(dy) < 0.5 && next < way.size() - 1) next++;
		if (dy > 0.1) rising = true;
		else if (dy < -0.2) rising = false;
		if (rising) body.keys.jump();
		else if (dy < -0.6) body.keys.sneak();
		if (far > 0.6) {
			Vec3 eye = p.getEyePosition();
			body.camera.aim(head, 20, new Vec3(eye.x + dx / far * 3, eye.y + Math.clamp(dy, -1, 1), eye.z + dz / far * 3));
			float yaw = (float) Math.toDegrees(Math.atan2(dz, dx)) - 90;
			if (Math.abs(Mth.wrapDegrees(yaw - p.getYRot())) < 45) body.keys.press("forward");
		} else if (far > 0.1) {
			body.keys.walk(p, dx, dz);
		}
	}

	private static Vec3 at(BlockPos cell) {
		return new Vec3(cell.getX() + 0.5, cell.getY(), cell.getZ() + 0.5);
	}

	private static boolean clear(LocalPlayer p, Vec3 to) {
		Vec3 by = to.subtract(p.position());
		int steps = Mth.ceil(by.length() * 4);
		for (int i = 1; i <= steps; i++) if (!p.level().noCollision(p, p.getBoundingBox().move(by.scale(i / (double) steps)))) return false;
		return true;
	}

	/** The shortest way to a cell with air above it, for a body two blocks high; null when none is found. */
	private static List<BlockPos> search(LocalPlayer p) {
		Level level = p.level();
		BlockPos start = p.blockPosition();
		Map<BlockPos, BlockPos> from = new HashMap<>();
		ArrayDeque<BlockPos> open = new ArrayDeque<>();
		from.put(start, start);
		open.add(start);
		while (!open.isEmpty() && from.size() < CELLS) {
			BlockPos c = open.poll();
			BlockPos over = c.above();
			if (passable(level, over) && level.getFluidState(over).isEmpty()) {
				List<BlockPos> way = new ArrayList<>(List.of(c));
				for (BlockPos b = c; !b.equals(start); ) way.add(b = from.get(b));
				Collections.reverse(way);
				return way;
			}
			for (Direction d : new Direction[] {Direction.UP, Direction.NORTH, Direction.EAST, Direction.SOUTH, Direction.WEST, Direction.DOWN}) {
				BlockPos n = c.relative(d);
				if (from.containsKey(n) || !passable(level, n) || !passable(level, n.above())) continue;
				from.put(n, c);
				open.add(n);
			}
		}
		return null;
	}

	private static boolean passable(Level level, BlockPos b) {
		return level.hasChunkAt(b) && !level.getFluidState(b).is(FluidTags.LAVA) && level.getBlockState(b).getCollisionShape(level, b).isEmpty();
	}
}
