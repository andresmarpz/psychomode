package dev.psychomode.act;

import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntitySelector;
import net.minecraft.world.level.ClipContext;
import net.minecraft.tags.FluidTags;
import net.minecraft.util.Mth;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

import java.util.List;
import java.util.function.Predicate;

/** Where to look to have something under the crosshair. */
public final class Sight {
	private Sight() {}

	/** What the crosshair is on, as the game will see it this tick. */
	public static HitResult crosshair(LocalPlayer p) {
		return p.raycastHitResult(1, p);
	}

	public static BlockHitResult crosshairBlock(LocalPlayer p) {
		return crosshair(p) instanceof BlockHitResult b && b.getType() == HitResult.Type.BLOCK ? b : null;
	}

	public static Entity crosshairEntity(LocalPlayer p) {
		return crosshair(p) instanceof EntityHitResult e ? e.getEntity() : null;
	}

	/** How far the player would fall if a block were gone; 0 when something else holds them, or water catches them. */
	static int drop(LocalPlayer p, BlockPos gone) {
		if (!p.onGround() || p.getAbilities().flying || gone.getY() > p.getBlockY() || gone.getY() < p.getBlockY() - 2) return 0;
		AABB box = p.getBoundingBox();
		int x0 = Mth.floor(box.minX + 1e-4), x1 = Mth.floor(box.maxX - 1e-4), z0 = Mth.floor(box.minZ + 1e-4), z1 = Mth.floor(box.maxZ - 1e-4);
		if (gone.getX() < x0 || gone.getX() > x1 || gone.getZ() < z0 || gone.getZ() > z1) return 0;
		int feet = Mth.floor(p.getY() - 0.01);
		BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
		for (int y = feet; y > feet - 64; y--) {
			if (y == feet - 1) {
				// Further down only what is well under the body catches it.
				x0 = Mth.floor(box.minX + 0.12);
				x1 = Mth.floor(box.maxX - 0.12);
				z0 = Mth.floor(box.minZ + 0.12);
				z1 = Mth.floor(box.maxZ - 0.12);
			}
			for (int x = x0; x <= x1; x++) for (int z = z0; z <= z1; z++) {
				at.set(x, y, z);
				if (at.equals(gone)) continue;
				BlockState s = p.level().getBlockState(at);
				if (s.getFluidState().is(FluidTags.LAVA)) return 99;
				if (still(s)) return 0;
				if (!s.getCollisionShape(p.level(), at).isEmpty()) return feet - y;
			}
		}
		return 99;
	}

	/** Whether the player, sliding on without a key held, would end with nothing under any part of the body and fall deep. */
	static boolean slidesOff(LocalPlayer p) {
		Vec3 v = p.getDeltaMovement();
		if (!p.onGround() || p.getAbilities().flying || v.x == 0 && v.z == 0 && !p.isInWater()) return false;
		// On most blocks 0.546 of the speed is left each tick, which adds up to 2.2 times the speed.
		AABB box = p.getBoundingBox().move(v.x * 2.3, 0, v.z * 2.3).deflate(0.02, 0, 0.02);
		int feet = Mth.floor(p.getY() - 0.01);
		for (BlockPos at : BlockPos.betweenClosed(Mth.floor(box.minX), feet - 3, Mth.floor(box.minZ), Mth.floor(box.maxX), feet, Mth.floor(box.maxZ))) {
			BlockState s = p.level().getBlockState(at);
			if (still(s) || !s.getCollisionShape(p.level(), at).isEmpty()) return false;
		}
		return true;
	}

	/** Whether the player hangs in water that runs down over nothing, or stands under it with the head in it. */
	static boolean inWaterfall(LocalPlayer p) {
		if (!p.isInWater() || p.getAbilities().flying) return false;
		BlockPos feet = p.blockPosition(), below = feet.below();
		if (!runs(p, feet)) return false;
		if (runs(p, feet.above())) return true;
		BlockState under = p.level().getBlockState(below);
		return !p.onGround() && !still(under) && under.getCollisionShape(p.level(), below).isEmpty();
	}

	private static boolean runs(LocalPlayer p, BlockPos at) {
		var fluid = p.level().getFluidState(at);
		return fluid.is(FluidTags.WATER) && !fluid.isSource();
	}

	/** The middle of a place next to the waterfall with air for the head and a floor not far down, or null. */
	static Vec3 besideWaterfall(LocalPlayer p) {
		BlockPos feet = p.blockPosition();
		Vec3 best = null;
		for (Direction d : Direction.Plane.HORIZONTAL) {
			BlockPos at = feet.relative(d);
			// At the bottom the water runs on over the floor, but no longer over the head.
			boolean shallow = runs(p, at) && p.level().getBlockState(at).getCollisionShape(p.level(), at).isEmpty() && !p.level().getBlockState(at.below()).getCollisionShape(p.level(), at.below()).isEmpty();
			if (!clear(p, at) && !shallow || !clear(p, at.above())) continue;
			for (int down = 1; down <= 3; down++) {
				BlockPos floor = at.below(down);
				if (clear(p, floor)) continue;
				Vec3 middle = Vec3.atBottomCenterOf(at);
				boolean holds = p.level().getFluidState(floor).isEmpty();
				if (holds && (best == null || middle.distanceToSqr(p.position()) < best.distanceToSqr(p.position()))) best = middle;
				break;
			}
		}
		return best;
	}

	private static boolean clear(LocalPlayer p, BlockPos at) {
		BlockState s = p.level().getBlockState(at);
		return s.getFluidState().isEmpty() && s.getCollisionShape(p.level(), at).isEmpty();
	}

	/** Whether lava is what the water would carry the player down to. */
	static boolean lavaBelow(LocalPlayer p) {
		BlockPos.MutableBlockPos at = p.blockPosition().mutable();
		for (int i = 0; i < 64; i++) {
			BlockState s = p.level().getBlockState(at.move(Direction.DOWN));
			if (s.getFluidState().is(FluidTags.LAVA)) return true;
			if (still(s) || !s.getCollisionShape(p.level(), at).isEmpty()) return false;
		}
		return false;
	}

	/** Water that catches a fall; what runs down an edge may end in the air. */
	private static boolean still(BlockState s) {
		return s.getFluidState().is(FluidTags.WATER) && s.getFluidState().isSource();
	}

	/** Whether a block is a fluid's source, which only a bucket can touch. */
	static boolean source(BlockState s) {
		return s.getBlock() instanceof LiquidBlock && s.getFluidState().isSource();
	}

	/** The fluid source or block the crosshair is on, as an empty bucket sees it. */
	static BlockHitResult crosshairSource(LocalPlayer p) {
		Vec3 eye = p.getEyePosition();
		BlockHitResult hit = p.level().clip(new ClipContext(eye, eye.add(p.getLookAngle().scale(p.blockInteractionRange())), ClipContext.Block.OUTLINE, ClipContext.Fluid.SOURCE_ONLY, p));
		return hit.getType() == HitResult.Type.BLOCK ? hit : null;
	}

	private static final double[] ACROSS = {0.5, 0.25, 0.75, 0.06, 0.94};

	/**
	 * The point of a block that can be seen and reached from {@code eye} and needs the smallest turn, or null.
	 * {@code face} asks for one side; {@code good} may refuse a hit. A point behind an entity is only taken when there is
	 * no other, as the crosshair would stay on the entity. A plan for later, made on another thread, only needs to know
	 * whether there is a point: entities will have moved, and can't be read there.
	 */
	public static Vec3 onBlock(LocalPlayer p, Vec3 eye, BlockPos pos, Direction face, Predicate<BlockHitResult> good) {
		return onBlock(p, eye, pos, face, good, Minecraft.getInstance().isSameThread());
	}

	private static Vec3 onBlock(LocalPlayer p, Vec3 eye, BlockPos pos, Direction face, Predicate<BlockHitResult> good, boolean careful) {
		BlockState state = p.level().getBlockState(pos);
		boolean source = source(state);
		VoxelShape shape = source ? Shapes.box(0, 0, 0, 1, 0.88, 1) : state.getShape(p.level(), pos, CollisionContext.of(p));
		if (shape.isEmpty()) return null;
		double reach = p.blockInteractionRange() - 0.05;
		Vec3 best = null;
		double least = Double.MAX_VALUE;
		List<Entity> near = !careful ? List.of() : p.level().getEntities(p, new AABB(eye, eye).inflate(reach), e -> EntitySelector.CAN_BE_PICKED.test(e) && e != p.getVehicle());
		for (AABB part : shape.toAabbs()) {
			AABB box = part.move(pos);
			for (Direction side : face == null ? Direction.values() : new Direction[] {face}) {
				double plane = side.getAxisDirection() == Direction.AxisDirection.POSITIVE ? box.max(side.getAxis()) : box.min(side.getAxis());
				double from = side.getAxis().choose(eye.x, eye.y, eye.z);
				if ((from - plane) * side.getAxisDirection().getStep() <= 0) continue;
				for (double u : ACROSS) {
					for (double v : ACROSS) {
						Vec3 at = switch (side.getAxis()) {
							case X -> new Vec3(plane, lerp(box.minY, box.maxY, u), lerp(box.minZ, box.maxZ, v));
							case Y -> new Vec3(lerp(box.minX, box.maxX, u), plane, lerp(box.minZ, box.maxZ, v));
							case Z -> new Vec3(lerp(box.minX, box.maxX, u), lerp(box.minY, box.maxY, v), plane);
						};
						if (eye.distanceToSqr(at) > reach * reach) continue;
						double turn = Camera.angleTo(p, at) + (u == 0.5 && v == 0.5 ? 0 : 2);
						if (turn >= least) continue;
						Vec3 past = at.add(at.subtract(eye).normalize().scale(0.02));
						BlockHitResult hit = p.level().clip(new ClipContext(eye, past, ClipContext.Block.OUTLINE, source ? ClipContext.Fluid.SOURCE_ONLY : ClipContext.Fluid.NONE, p));
						if (hit.getType() != HitResult.Type.BLOCK || !hit.getBlockPos().equals(pos)) continue;
						if (face != null && hit.getDirection() != face || good != null && !good.test(hit)) continue;
						if (near.stream().anyMatch(e -> e.getBoundingBox().inflate(e.getPickRadius()).clip(eye, at).isPresent())) {
							turn += 1000;
							if (turn >= least) continue;
						}
						if (careful && !steady(p, eye, at, pos, source)) {
							turn += 30;
							if (turn >= least) continue;
						}
						least = turn;
						best = at;
					}
				}
			}
		}
		return best;
	}

	/** Whether a point is also hit by a hand that is off by a hair, and not at the rim of what is in front. */
	private static boolean steady(LocalPlayer p, Vec3 eye, Vec3 at, BlockPos pos, boolean source) {
		Vec3 ahead = at.subtract(eye).normalize();
		Vec3 right = new Vec3(-ahead.z, 0, ahead.x);
		right = right.lengthSqr() < 1e-6 ? new Vec3(1, 0, 0) : right.normalize();
		Vec3 up = right.cross(ahead);
		for (int i = 0; i < 4; i++) {
			Vec3 to = at.add((i < 2 ? right : up).scale(i % 2 == 0 ? 0.03 : -0.03)).add(ahead.scale(0.3));
			BlockHitResult hit = p.level().clip(new ClipContext(eye, to, ClipContext.Block.OUTLINE, source ? ClipContext.Fluid.SOURCE_ONLY : ClipContext.Fluid.NONE, p));
			if (hit.getType() != HitResult.Type.BLOCK || !hit.getBlockPos().equals(pos)) return false;
		}
		return true;
	}

	private static double lerp(double a, double b, double t) {
		return a + (b - a) * t;
	}

	/** The point of an entity to look at: near its middle, nudged towards what is visible. Null when it is hidden. */
	public static Vec3 onEntity(LocalPlayer p, Entity e) {
		AABB box = e.getBoundingBox();
		Vec3 eye = p.getEyePosition();
		for (double up : new double[] {0.6, 0.85, 0.35, 0.95, 0.1}) {
			for (double side : new double[] {0, 0.35, -0.35}) {
				Vec3 flat = new Vec3(eye.z - e.getZ(), 0, e.getX() - eye.x);
				Vec3 at = new Vec3(e.getX(), lerp(box.minY, box.maxY, up), e.getZ());
				if (side != 0) at = at.add(flat.normalize().scale(side * box.getXsize()));
				if (p.level().clip(new ClipContext(eye, at, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p)).getType() == HitResult.Type.MISS) return at;
			}
		}
		return null;
	}

	/**
	 * The point at the height the view has now, while that is well on the body; else {@code at}. One that was struck hops,
	 * and a view that followed it would nod.
	 */
	static Vec3 level(LocalPlayer p, Entity e, Vec3 at) {
		Vec3 eye = p.getEyePosition();
		AABB box = e.getBoundingBox();
		double y = eye.y - Math.tan(Math.toRadians(p.getXRot())) * Math.hypot(at.x - eye.x, at.z - eye.z);
		if (y < box.minY + 0.3 * box.getYsize() || y > box.minY + 0.85 * box.getYsize()) return at;
		Vec3 level = new Vec3(at.x, y, at.z);
		return p.level().clip(new ClipContext(eye, level, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p)).getType() == HitResult.Type.MISS ? level : at;
	}

	/** Whether nothing solid is between the player's eyes and an entity. */
	public static boolean clear(LocalPlayer p, Entity e) {
		return onEntity(p, e) != null;
	}
}
