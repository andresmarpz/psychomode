package dev.psychomode.nav;

import dev.psychomode.act.Action;
import dev.psychomode.act.Build;
import dev.psychomode.act.Hands;
import dev.psychomode.act.Items;
import dev.psychomode.act.Placing;
import dev.psychomode.act.Sight;
import dev.psychomode.api.Args;
import dev.psychomode.engine.ScriptError;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import it.unimi.dsi.fastutil.longs.LongSet;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Predicate;

/** Goes somewhere. The way is planned on another thread and walked with the movement keys. */
public final class Walk extends Action {
	private static final ExecutorService PLANNERS = Executors.newFixedThreadPool(2, r -> {
		Thread t = new Thread(r, "Psychomode planner");
		t.setDaemon(true);
		t.setPriority(Thread.NORM_PRIORITY - 1);
		return t;
	});

	/**
	 * What the script asked for: {@code targets} or an {@code entity}, or {@code wants} to stand where one of them can
	 * be placed. {@code within} is below 0 when it did not say.
	 */
	public record Order(List<BlockPos> targets, List<Placing.Want> wants, boolean anyHeight, Integer entity, double within, boolean touch, boolean exact,
		boolean sprint, Predicate<BlockState> dig, LongSet digAt, Predicate<ItemStack> blocks, LongSet avoid, double seconds) {}

	private final Order order;
	private List<Planner.Step> path = List.of();
	private int at;
	private boolean complete;
	private boolean found;
	private CompletableFuture<Planner.Path> planning;
	private Planner.Goal goal;
	/** At the end of the way: the block to lean out from, and where to. */
	private BlockPos leanFrom;
	private Direction lean;
	private int leaning;
	private boolean extending;
	private BlockPos aimedFor;
	/** Ticks spent on the step it is at. */
	private int spent;
	private int plannedAt;
	/** Where it last hopped about for too long. */
	private BlockPos hopped;
	/** Where it last got to, more than a hop from where it was before, and when. */
	private Vec3 gotTo;
	private int gotAt;
	private Action child;
	private boolean building;
	/** Places what it goes to build as soon as it can, when it has the hands. */
	private Build passing;
	private final LongOpenHashSet ahead = new LongOpenHashSet();
	private int failures;
	private long lastCell;
	private int lastMove;
	/** The step headed for, and how far off it a body may be before it is lost. */
	private int headed = -1;
	private int stray;
	private BlockPos opened;
	private Terrain near;
	private final List<Object> placed = new ArrayList<>();
	private int mined;

	public Walk(Order order) {
		super(order.dig != null || order.blocks != null ? HANDS | LEGS : LEGS);
		this.order = order;
		if (order.wants != null && (order.dig != null || order.blocks != null)) passing = new Build(order.wants, Integer.MAX_VALUE).many().anyOrder().later(b -> ahead.contains(b.asLong()));
	}

	@Override
	public String called() {
		return "goTo";
	}

	/** Builds while it only walks, but not into its own way. */
	private void pass(LocalPlayer p) {
		if (passing == null) return;
		if (at < path.size() && (path.get(at).move() != Planner.Move.WALK || !path.get(at).dig().isEmpty())) {
			body.camera.free(passing);
			return;
		}
		ahead.clear();
		for (int i = at; i < path.size(); i++) {
			ahead.add(BlockPos.asLong(path.get(i).x(), path.get(i).y(), path.get(i).z()));
			ahead.add(BlockPos.asLong(path.get(i).x(), path.get(i).y() + 1, path.get(i).z()));
		}
		adopt(passing);
		boolean all = runChild(passing, p);
		built = passing.placed();
		if (all) passing = null;
	}

	private int built;

	// ---------- planning ----------

	/** The cell the feet are in, as the planner counts: on a slab it is the one above. */
	public static BlockPos cell(LocalPlayer p) {
		return new BlockPos(p.getBlockX(), Mth.floor(p.getY() + 0.5), p.getBlockZ());
	}

	private BlockPos start(LocalPlayer p, Terrain t) {
		BlockPos c = cell(p);
		if (t.stand(c.getX(), c.getY(), c.getZ())) return c;
		// Over an edge the feet rest on a neighbour.
		AABB box = p.getBoundingBox();
		for (double x : new double[] {box.minX, box.maxX}) {
			for (double z : new double[] {box.minZ, box.maxZ}) {
				BlockPos n = BlockPos.containing(x, c.getY(), z);
				if (t.stand(n.getX(), n.getY(), n.getZ())) return n;
			}
		}
		return c;
	}

	private Planner.Goal goal(LocalPlayer p, Terrain t) {
		Goals.Slope slope = order.blocks != null || order.dig != null ? Goals.Slope.WORK : Goals.Slope.WALK;
		List<BlockPos> targets = order.targets;
		double within = order.within;
		if (order.entity != null) {
			Entity e = p.level().getEntity(order.entity);
			if (e == null) throw new ScriptError("Gone", "that entity is gone");
			aimedFor = e.blockPosition();
			targets = List.of(BlockPos.containing(e.getX(), e.getY() + 0.5, e.getZ()));
			if (within < 0) within = 1.5;
		}
		if (order.wants != null) return new Goals.Spot(p, t, order.wants, slope);
		if (order.touch) return Goals.touching(p, t, targets, order.dig != null, slope);
		if (order.anyHeight) return Goals.column(targets.getFirst().getX(), targets.getFirst().getZ(), Math.max(0, within));
		if (within < 0) {
			List<BlockPos> free = targets.stream().filter(b -> t.stand(b.getX(), b.getY(), b.getZ()) || t.cell(b.getX(), b.getY(), b.getZ()).kind() == Terrain.Kind.UNKNOWN
				// It can dig its way in.
				|| t.cell(b.getX(), b.getY(), b.getZ()).dig() >= 0 && !t.cell(b.getX(), b.getY() - 1, b.getZ()).open()
				// It can put up the floor for it.
				|| order.blocks != null && t.cell(b.getX(), b.getY(), b.getZ()).open() && t.cell(b.getX(), b.getY() + 1, b.getZ()).open()).toList();
			return free.isEmpty() ? Goals.near(targets, 1.5, slope) : Goals.near(free, 0, slope);
		}
		return Goals.near(targets, within, slope);
	}

	private void plan(LocalPlayer p, BlockPos from, boolean extend) {
		if (planning != null) planning.cancel(true);
		Terrain main = new LevelTerrain(p, null, null);
		BlockPos s = from != null ? from : start(p, main);
		Terrain t = new LevelTerrain(p, order.dig, order.digAt);
		Planner.Goal goal = goal(p, t);
		this.goal = goal;
		int blocks = order.blocks == null ? 0 : blocksLeft(p);
		int deepest = p.getHealth() >= 18 ? 7 : p.getHealth() >= 14 ? 5 : 3;
		extending = extend;
		plannedAt = age;
		planning = CompletableFuture.supplyAsync(() -> {
			for (int i = 0; ; i++) {
				try {
					return new Planner(t, order.dig != null, blocks, order.dig != null || blocks > 0 ? 150_000 : 250_000).deepest(deepest).avoid(order.avoid).find(s.getX(), s.getY(), s.getZ(), goal);
				} catch (RuntimeException e) {
					// A chunk changed while it was read.
					if (i == 2) throw e;
				}
			}
		}, PLANNERS);
	}

	private int blocksLeft(LocalPlayer p) {
		int n = 0;
		for (int i = 0; i < 36; i++) {
			ItemStack s = p.getInventory().getItem(i);
			if (order.blocks.test(s) && s.getItem() instanceof BlockItem) n += s.getCount();
		}
		return n;
	}

	private void planned(LocalPlayer p) {
		if (planning == null || !planning.isDone()) return;
		Planner.Path next;
		try {
			next = planning.join();
		} catch (CompletionException e) {
			throw e.getCause() instanceof RuntimeException r ? r : e;
		} finally {
			planning = null;
		}
		if (next == null) {
			if (extending && at < path.size()) return;
			if (order.entity != null && found) return;
			String why = order.blocks != null && blocksLeft(p) == 0 ? ", and none of the blocks to place are carried"
				: order.dig != null || order.blocks != null ? "" : " without digging or placing blocks; a script may allow that with { dig: true, place: true }";
			throw new ScriptError("NoPath", "there is no way there" + why);
		}
		if (extending) {
			List<Planner.Step> longer = new ArrayList<>(path.subList(Math.min(at, path.size()), path.size()));
			longer.addAll(next.steps());
			path = longer;
			at = 0;
		} else {
			path = next.steps();
			at = 0;
			// Planned while walking: go on from where the feet are now.
			BlockPos c = cell(p);
			for (int i = 0; i < Math.min(12, path.size()); i++) {
				Planner.Step s = path.get(i);
				if (unbuilt(s)) break;
				if (s.x() == c.getX() && s.y() == c.getY() && s.z() == c.getZ()) at = i + 1;
			}
		}
		complete = next.complete();
		lean = complete && goal instanceof Goals.Spot s ? s.lean() : null;
		leanFrom = lean == null ? null : ((Goals.Spot) goal).at();
		leaning = 0;
		headed = -1;
		found = true;
		lastMove = age;
	}

	@Override
	public String toString() {
		if (planning != null && !found) return "looking for a way" + (age - plannedAt > 20 ? " for " + (age - plannedAt) / 20 + " s" : "");
		if (child != null) return child + " on the way";
		if (at >= path.size()) return "arriving";
		Planner.Step end = path.getLast();
		return "walking to " + end.x() + " " + end.y() + " " + end.z() + " (" + path.get(at).move().name().toLowerCase() + ", " + (path.size() - at) + " steps left)";
	}

	// ---------- walking ----------

	@Override
	protected boolean tick(LocalPlayer p) {
		if (gotTo == null || p.position().distanceTo(gotTo) > 2) {
			gotTo = p.position();
			gotAt = age;
		}
		if (age > order.seconds * 20) {
			int stood = (age - gotAt) / 20;
			throw new ScriptError("Timeout", "still not there after " + Math.round(order.seconds) + " seconds, at " + cell(p).toShortString() + (stood < 5 ? "" : ", where it has not got on for " + stood + " seconds"));
		}
		near = new LevelTerrain(p, null, null);
		if (child != null) return work(p);
		boolean settled = p.onGround() || p.isInWater() || p.onClimbable() || p.getAbilities().flying;
		if (!found) {
			if (planning == null && (settled || age > 20)) plan(p, null, false);
			planned(p);
			if (!found) return false;
		}
		planned(p);
		if (order.entity != null) {
			Entity e = p.level().getEntity(order.entity);
			// An item is picked up on arrival.
			if (e == null && aimedFor.closerToCenterThan(p.position(), 2.5)) return arrived(p);
			if (e == null) throw new ScriptError("Gone", "that entity is gone");
			if (planning == null && age - plannedAt > 8 && e.blockPosition().distSqr(aimedFor) > 2 && settled) plan(p, null, false);
		}
		if (!complete && planning == null && path.size() - at < 8 && !path.isEmpty()) {
			Planner.Step end = path.getLast();
			plan(p, new BlockPos(end.x(), end.y(), end.z()), true);
		}

		advance(p);
		if (closeDoor(p)) return false;
		pass(p);
		if (at >= path.size()) {
			if (!complete) return false;
			if (order.exact && order.targets != null && !order.targets.isEmpty() && !centre(p)) return false;
			if (lean != null && !lean(p)) return false;
			if (lean == null && goal instanceof Goals.Spot s && ++leaning < 20 && !s.sure().is(p.level().getBlockState(s.sure().pos())) && !Placing.possible(p, p.getEyePosition(), s.sure()) && !centre(p)) return false;
			if (order.touch && ++leaning < 20 && order.targets.stream().noneMatch(b -> Sight.onBlock(p, p.getEyePosition(), b, null, null) != null) && !centre(p)) return false;
			return arrived(p);
		}
		BlockPos c = cell(p);
		long key = c.asLong() ^ at;
		if (key != lastCell) {
			lastCell = key;
			lastMove = age;
		}
		Planner.Step s = path.get(at);
		int off = Math.max(Math.abs(s.x() - c.getX()), Math.abs(s.z() - c.getZ()));
		if (headed != at) {
			headed = at;
			spent = 0;
			stray = off + 2;
		}
		boolean lost = off > stray || (settled && (c.getY() < s.y() - 1 && s.move() != Planner.Move.CLIMB || c.getY() > s.y() + 24));
		// Hopping in one place is not getting on either, and twice in the same place another way will not do better.
		if (++spent > 160) {
			lost = true;
			if (hopped != null && c.distManhattan(hopped) <= 1) throw new ScriptError("Stuck", "stuck at " + c.toShortString() + " on the way (" + s.move().name().toLowerCase() + "), hopping and not getting on");
			hopped = c;
		}
		if (age - lastMove > 40 || lost) {
			spent = 0;
			if (planning == null) retry(p, "Stuck", "stuck at " + c.toShortString() + " on the way (" + s.move().name().toLowerCase() + ")");
			return false;
		}
		step(p, s);
		return false;
	}

	private boolean arrived(LocalPlayer p) {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("x", p.getX());
		out.put("y", p.getY());
		out.put("z", p.getZ());
		out.put("placed", placed);
		out.put("mined", mined);
		out.put("built", built);
		if (goal instanceof Goals.Spot s && s.sure() != null) out.put("aim", Args.at(s.sure().pos()));
		// It may be only an edge of it that the hand can get at, which `world.sees` misses.
		if (order.touch && order.targets != null) order.targets.stream().filter(b -> Sight.onBlock(p, p.getEyePosition(), b, null, null) != null).findFirst().ifPresent(b -> out.put("aim", Args.at(b)));
		value = out;
		return true;
	}

	private void retry(LocalPlayer p, String name, String message) {
		if (++failures > 5) throw new ScriptError(name, message);
		plan(p, null, false);
		lastMove = age;
	}

	private static Vec3 centre(Planner.Step s) {
		return new Vec3(s.x() + 0.5, s.y(), s.z() + 0.5);
	}

	/** The middle of a step; in a doorway, of the room the open door leaves. */
	private static Vec3 beside(LocalPlayer p, Planner.Step s) {
		BlockPos b = new BlockPos(s.x(), s.y(), s.z());
		BlockState state = p.level().getBlockState(b);
		if (!state.hasProperty(BlockStateProperties.OPEN)) return centre(s);
		var shape = state.getCollisionShape(p.level(), b);
		if (shape.isEmpty()) return centre(s);
		AABB leaf = shape.bounds();
		double x = leaf.getXsize() > 0.5 ? 0 : leaf.minX < 0.3 ? 0.09 : -0.09, z = leaf.getZsize() > 0.5 ? 0 : leaf.minZ < 0.3 ? 0.09 : -0.09;
		return centre(s).add(x, 0, z);
	}

	/** Moves on past every step that is done, or that a straight line makes needless. */
	private void advance(LocalPlayer p) {
		BlockPos c = cell(p);
		while (at < path.size()) {
			Planner.Step s = path.get(at);
			boolean here = s.x() == c.getX() && s.y() == c.getY() && s.z() == c.getZ();
			boolean rests = p.onGround() || p.isInWater() || p.onClimbable();
			double off = centre(s).subtract(p.position()).horizontalDistance();
			boolean last = at == path.size() - 1;
			if (!here || !rests && s.move() != Planner.Move.WALK || off > (last ? 0.45 : 0.4)) break;
			if (unbuilt(s)) break;
			at++;
		}
		if (!p.onGround()) return;
		for (int i = Math.min(path.size() - 1, at + 7); i > at; i--) {
			if (straight(p, i)) {
				at = i;
				return;
			}
		}
	}

	/** A bridge without its block: a body that leans out is over there already, but the step is not done. */
	private boolean unbuilt(Planner.Step s) {
		return s.move() == Planner.Move.BRIDGE && !near.cell(s.x(), s.y() - 1, s.z()).solid();
	}

	private boolean straight(LocalPlayer p, int to) {
		int y = cell(p).getY();
		for (int i = at; i <= to; i++) if (path.get(i).move() != Planner.Move.WALK || path.get(i).y() != y) return false;
		Vec3 from = p.position(), end = centre(path.get(to));
		Vec3 way = new Vec3(end.x - from.x, 0, end.z - from.z);
		int n = (int) Math.ceil(way.length() / 0.3);
		for (int i = 0; i <= n; i++) {
			double x = from.x + way.x * i / n, z = from.z + way.z * i / n;
			for (int k = 0; k < 4; k++) {
				int bx = Mth.floor(x + ((k & 1) == 0 ? -0.33 : 0.33)), bz = Mth.floor(z + ((k & 2) == 0 ? -0.33 : 0.33));
				if (!near.stand(bx, y, bz) || near.cell(bx, y, bz).kind() == Terrain.Kind.DOOR) return false;
			}
		}
		return true;
	}

	private void step(LocalPlayer p, Planner.Step s) {
		// Straight down only from the middle of the block, so that it lands on the next one.
		if (!s.dig().isEmpty() && s.dig().getLast()[1] < cell(p).getY() && s.dig().size() == 1 && p.onGround()) {
			double x = s.x() + 0.5 - p.getX(), z = s.z() + 0.5 - p.getZ();
			if (Math.hypot(x, z) < 1.2 && Math.hypot(x, z) > 0.2) {
				body.keys.sneak();
				body.keys.walk(p, x, z);
				return;
			}
		}
		for (long[] d : s.dig()) {
			if (!near.cell((int) d[0], (int) d[1], (int) d[2]).open()) {
				begin(new Hands.Mine(new BlockPos((int) d[0], (int) d[1], (int) d[2]), true, false));
				mined++;
				return;
			}
		}
		Vec3 to = beside(p, s);
		double dx = to.x - p.getX(), dz = to.z - p.getZ(), far = Math.hypot(dx, dz);
		boolean water = p.isInWater();
		switch (s.move()) {
			case PILLAR -> {
				pillar(p, s, dx, dz, far);
				return;
			}
			case BRIDGE -> {
				if (!near.cell(s.x(), s.y() - 1, s.z()).solid()) {
					// Nobody leans out through the shut door of the doorway they stand in.
					if (!door(p, s)) bridge(p, s);
					return;
				}
			}
			case CLIMB -> {
				if (s.y() > p.getY() - 0.05) body.keys.jump();
				if (far > 0.15) steer(p, dx, dz, far, false);
				return;
			}
			default -> {
				if (door(p, s)) return;
			}
		}
		if (water && (s.y() + 0.2 > p.getY() || p.isUnderWater())) body.keys.jump();
		double rise = s.y() + near.floor(s.x(), s.y(), s.z()) - p.getY();
		if (p.onGround()) {
			if (s.move() == Planner.Move.LEAP) {
				double left = Math.max(Math.abs(dx), Math.abs(dz));
				if (left < 1.75) body.keys.jump();
			} else if (rise > 0.6 && (far < 1.35 || p.horizontalCollision)) {
				body.keys.jump();
			}
		}
		if (!p.onGround() && !water && !p.onClimbable() && !p.getAbilities().flying) {
			double[] on = glide(p, s.y() + near.floor(s.x(), s.y(), s.z()));
			if (!lands(p, s.y(), on)) {
				// Where it would come down there is nothing to stand on: towards the middle of the block, or back.
				dx = s.x() + 0.5 - p.getX() - on[0];
				dz = s.z() + 0.5 - p.getZ() - on[1];
				if (Math.hypot(dx, dz) > 0.05) body.keys.walk(p, dx, dz);
				return;
			}
		}
		steer(p, dx, dz, far, s.move() != Planner.Move.FALL && s.move() != Planner.Move.LEAP && rise < 0.6);
	}

	/** How far the body still flies, without a key held, until it is down at a height. */
	private static double[] glide(LocalPlayer p, double floor) {
		Vec3 v = p.getDeltaMovement();
		double y = p.getY(), fall = v.y;
		int n = 0;
		while (n < 80 && (y > floor || fall > 0)) {
			y += fall;
			fall = (fall - 0.08) * 0.98;
			n++;
		}
		double k = (1 - Math.pow(0.91, n)) / 0.09;
		return new double[] {v.x * k, v.z * k};
	}

	private boolean lands(LocalPlayer p, int y, double[] on) {
		double x = p.getX() + on[0], z = p.getZ() + on[1];
		// Holding the key carries it further, so it looks a little ahead too.
		double far = Math.max(0.01, Math.hypot(on[0], on[1])), ax = on[0] / far * 0.3, az = on[1] / far * 0.3;
		return holds(x, y, z) && holds(x + ax, y, z + az);
	}

	private boolean holds(double x, int y, double z) {
		return near.stand(Mth.floor(x), y, Mth.floor(z));
	}

	/** Heads for a point, looking there unless the hands need the head. */
	private void steer(LocalPlayer p, double dx, double dz, double far, boolean mindEdges) {
		boolean looks = true;
		if (far > 0.8) {
			Vec3 eye = p.getEyePosition();
			double k = Math.max(1, 3 / far);
			looks = body.camera.aim(this, 1, new Vec3(eye.x + dx * k, eye.y - 0.35 * far * k / 3, eye.z + dz * k));
		} else if (at + 1 < path.size()) {
			Vec3 next = centre(path.get(at + 1));
			looks = body.camera.aim(this, 1, new Vec3(next.x, p.getEyeY() - 0.2, next.z));
		}
		if (far < 0.08) return;
		body.keys.walk(p, dx, dz);
		double left = far + (path.size() - at - 1);
		float turn = Math.abs(Mth.wrapDegrees((float) (Math.toDegrees(Math.atan2(dz, dx)) - 90) - p.getYRot()));
		if (order.sprint && left > 1.8 && turn < 35 && path.get(at).move() != Planner.Move.LEAP) body.keys.sprint();
		if (mindEdges && p.onGround()) {
			Vec3 v = p.getDeltaMovement();
			int x = Mth.floor(p.getX() + v.x * 3), z = Mth.floor(p.getZ() + v.z * 3), y = cell(p).getY();
			if ((x != p.getBlockX() || z != p.getBlockZ()) && !near.stand(x, y, z) && near.cell(x, y, z).open()) body.keys.sneak();
			else if (!near.stand(p.getBlockX(), y, p.getBlockZ())) body.keys.sneak();
		}
	}

	/** Sneaks out over the edge. */
	private boolean lean(LocalPlayer p) {
		double x = p.getX() - leanFrom.getX() - 0.5, z = p.getZ() - leanFrom.getZ() - 0.5;
		double out = x * lean.getStepX() + z * lean.getStepZ(), aside = lean.getStepX() != 0 ? z : x;
		if (out > Goals.LEAN - 0.06 || ++leaning > 40) return true;
		body.keys.sneak();
		double back = Math.abs(aside) > 0.2 ? -aside : 0;
		body.keys.walk(p, lean.getStepX() + (lean.getStepX() == 0 ? back : 0), lean.getStepZ() + (lean.getStepZ() == 0 ? back : 0));
		return false;
	}

	/** Small sneaking steps to the middle of the block. */
	private boolean centre(LocalPlayer p) {
		BlockPos t = cell(p);
		Vec3 v = p.getDeltaMovement();
		double dx = t.getX() + 0.5 - p.getX() - v.x * 2, dz = t.getZ() + 0.5 - p.getZ() - v.z * 2;
		if (Math.hypot(t.getX() + 0.5 - p.getX(), t.getZ() + 0.5 - p.getZ()) < 0.1) return true;
		if (Math.hypot(dx, dz) > 0.04) {
			body.keys.sneak();
			body.keys.walk(p, dx, dz);
		}
		return false;
	}

	// ---------- work on the way ----------

	private void begin(Action a) {
		child = a;
		adopt(a);
	}

	private boolean work(LocalPlayer p) {
		if (building) {
			Planner.Step s = path.get(at);
			body.keys.sneak();
			body.keys.walk(p, s.x() + 0.5 - p.getX(), s.z() + 0.5 - p.getZ());
		}
		try {
			if (!runChild(child, p)) return false;
			if (building) {
				Planner.Step s = path.get(at);
				if (near.cell(s.x(), s.y() - 1, s.z()).solid()) put(new BlockPos(s.x(), s.y() - 1, s.z()));
			}
		} catch (ScriptError e) {
			opened = null;
			body.camera.free(child);
			retry(p, e.name, e.getMessage());
		}
		child = null;
		building = false;
		lastMove = age;
		return false;
	}

	private void put(BlockPos b) {
		placed.add(Args.at(b));
		run.scaffolding.add(b);
	}

	private BlockState filler(LocalPlayer p) {
		int slot = Items.find(p, s -> order.blocks.test(s) && s.getItem() instanceof BlockItem);
		if (slot < 0) throw new ScriptError("NoItem", "no blocks left to place on the way");
		return ((BlockItem) p.getInventory().getItem(slot).getItem()).getBlock().defaultBlockState();
	}

	/** Leans over the edge, sneaking, and puts the next block against the side of this one. */
	private void bridge(LocalPlayer p, Planner.Step s) {
		begin(new Build(List.of(new Placing.Want(new BlockPos(s.x(), s.y() - 1, s.z()), filler(p), Set.of())), 60));
		building = true;
		work(p);
	}

	/** Jumps and puts a block under the feet. */
	private void pillar(LocalPlayer p, Planner.Step s, double dx, double dz, double far) {
		BlockPos under = new BlockPos(s.x(), s.y() - 1, s.z());
		if (near.cell(under.getX(), under.getY(), under.getZ()).solid()) {
			put(under);
			path = new ArrayList<>(path);
			path.set(at, new Planner.Step(s.x(), s.y(), s.z(), Planner.Move.FALL, List.of()));
			return;
		}
		if (p.onGround() && far > 0.25) {
			body.keys.sneak();
			body.keys.walk(p, dx, dz);
			return;
		}
		BlockState filler = filler(p);
		Items.hold(p, Items.find(p, i -> i.getItem() == filler.getBlock().asItem()));
		body.camera.turn(this, 10, p.getYRot(), 90);
		// On a chest the click would open it.
		BlockPos floor = under.below();
		if (Placing.opens(p, p.level().getBlockState(floor), floor)) body.keys.sneak();
		if (p.getXRot() < 80) return;
		body.keys.jump();
		BlockHitResult on = Sight.crosshairBlock(p);
		if (p.getY() > s.y() + 0.01 && on != null && (on.getDirection() == Direction.UP && on.getBlockPos().equals(floor) || on.getBlockPos().equals(under) && gives(p, under))) body.keys.clickUse();
	}

	/** Snow one layer high, short grass and the like take the click themselves, and the block goes where they are. */
	private static boolean gives(LocalPlayer p, BlockPos b) {
		BlockState state = p.level().getBlockState(b);
		return state.canBeReplaced() && state.getCollisionShape(p.level(), b).isEmpty();
	}

	/** Opens a door that is in the way, into its block or out of it. True while it does. */
	private boolean door(LocalPlayer p, Planner.Step s) {
		BlockPos feet = cell(p);
		boolean from = near.cell(feet.getX(), feet.getY(), feet.getZ()).kind() == Terrain.Kind.DOOR;
		// Also a step up or down into a doorway, not only a level one.
		if (!from && s.move() != Planner.Move.DOOR && near.cell(s.x(), s.y(), s.z()).kind() != Terrain.Kind.DOOR) return false;
		for (BlockPos b : new BlockPos[] {feet, feet.above(), new BlockPos(s.x(), s.y(), s.z()), new BlockPos(s.x(), s.y() + 1, s.z())}) {
			if (blocks(p, b, centre(s))) {
				begin(new Hands.Interact(b, null, false, null));
				opened = b;
				return true;
			}
		}
		return false;
	}

	private static boolean blocks(LocalPlayer p, BlockPos b, Vec3 to) {
		BlockState state = p.level().getBlockState(b);
		if (!state.hasProperty(BlockStateProperties.OPEN)) return false;
		var shape = state.getCollisionShape(p.level(), b);
		if (shape.isEmpty()) return false;
		// Lined up with the doorway first: an open leaf beside it is not in the way, and to use it again would shut it.
		Vec3 go = to.subtract(p.position());
		Vec3 aside = Math.abs(go.x) < Math.abs(go.z) ? new Vec3(go.x, 0, 0) : new Vec3(0, 0, go.z);
		AABB from = p.getBoundingBox().deflate(0.05).move(aside);
		AABB way = from.minmax(from.move(go.subtract(aside)));
		return shape.toAabbs().stream().anyMatch(a -> a.move(b).intersects(way));
	}

	/** Shuts the door it opened, once through. */
	private boolean closeDoor(LocalPlayer p) {
		if (opened == null) return false;
		double far = opened.distToCenterSqr(p.getX(), opened.getY() + 0.5, p.getZ());
		for (int i = at; i < path.size(); i++) if (path.get(i).x() == opened.getX() && path.get(i).z() == opened.getZ()) return false;
		if (far < 1.2) return false;
		BlockPos b = opened;
		opened = null;
		BlockState state = p.level().getBlockState(b);
		if (far > 9 || !state.hasProperty(BlockStateProperties.OPEN) || !state.getValue(BlockStateProperties.OPEN)) return false;
		begin(new Hands.Interact(b, null, false, null));
		return true;
	}

	@Override
	protected void ended() {
		if (planning != null) planning.cancel(true);
		if (building && at < path.size() && near != null) {
			Planner.Step s = path.get(at);
			if (near.cell(s.x(), s.y() - 1, s.z()).solid()) put(new BlockPos(s.x(), s.y() - 1, s.z()));
		}
		if (child != null) body.camera.free(child);
		if (passing != null) body.camera.free(passing);
	}
}
