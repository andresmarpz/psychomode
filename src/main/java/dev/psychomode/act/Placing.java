package dev.psychomode.act;

import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.tags.FluidTags;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.StandingAndWallBlockItem;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.FenceGateBlock;
import net.minecraft.world.level.block.LeverBlock;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.LiquidBlockContainer;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.block.state.properties.SlabType;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.Arrays;
import java.util.Comparator;
import java.util.Set;

/** Which click makes a block the way it is wanted, by the game's own rules. Works for any place to stand, on any thread. */
public final class Placing {
	private Placing() {}

	/** Several of these go in one block, each a click more. */
	private static final Set<String> MORE = Set.of("layers", "candles", "pickles", "eggs", "flower_amount", "segment_amount");
	/** These are set by using the block once it is there. */
	private static final Set<String> TURNED = Set.of("delay", "mode", "open", "note", "inverted");

	/** The item that makes a block: a bucket for a fluid. */
	public static Item item(BlockState s) {
		return s.getBlock() instanceof LiquidBlock ? BuiltInRegistries.ITEM.getValue(s.getFluidState().getType().getBucket()) : s.getBlock().asItem();
	}

	/** Whether water poured on a block goes into it. */
	private static boolean soaks(LocalPlayer p, BlockPos pos, BlockState now, Want w) {
		return w.state.getFluidState().is(FluidTags.WATER) && now.getBlock() instanceof LiquidBlockContainer c
			&& c.canPlaceLiquid(p, p.level(), pos, now, w.state.getFluidState());
	}

	/** One block to be: {@code strict} are the properties that were named, which must come out as asked. */
	public static final class Want {
		final BlockPos pos;
		final BlockState state;
		final Set<Property<?>> strict;
		/** Poured from a bucket, also into a block that takes water. */
		final boolean fluid;
		int retryAt;
		int tries;
		BlockState last;

		public Want(BlockPos pos, BlockState state, Set<Property<?>> strict) {
			this.pos = pos;
			this.state = state;
			this.strict = strict;
			this.fluid = state.getBlock() instanceof LiquidBlock;
		}

		public boolean fluid() {
			return fluid;
		}

		public BlockPos pos() {
			return pos;
		}

		public boolean is(BlockState now) {
			if (now == state) return true;
			if (fluid) return now.getFluidState().isSource() && now.getFluidState().getType() == state.getFluidState().getType();
			if (now.getBlock() != state.getBlock()) return false;
			for (Property<?> p : strict) if (!now.getValue(p).equals(state.getValue(p))) return false;
			return true;
		}

		/** Whether a block is this one, or can become it with more clicks. */
		boolean leadsTo(BlockState made) {
			if (fluid || made.getBlock() != state.getBlock()) return false;
			for (Property<?> p : strict) if (!made.getValue(p).equals(state.getValue(p)) && !more(p, made) && !turned(p)) return false;
			return true;
		}

		/** Whether nothing has to be taken away to get from a block to this one. */
		public boolean canBecome(BlockState now) {
			return fluid ? state.getFluidState().is(FluidTags.WATER) && now.getBlock() instanceof LiquidBlockContainer : leadsTo(now);
		}

		/** Whether another item has to go into the block that is there. */
		boolean needsMore(BlockState now) {
			return strict.stream().anyMatch(p -> !now.getValue(p).equals(state.getValue(p)) && more(p, now));
		}

		private boolean more(Property<?> p, BlockState now) {
			if (state.getValue(p) == SlabType.DOUBLE) return true;
			return MORE.contains(p.getName()) && p instanceof IntegerProperty i && now.getValue(i) < state.getValue(i);
		}

		private boolean turned(Property<?> p) {
			return TURNED.contains(p.getName()) || p.getName().equals("powered") && state.getBlock() instanceof LeverBlock;
		}
	}

	/** A click on a block's side; {@code use} when it changes that block, not places one. */
	record Click(Want want, Direction face, Vec3 at, boolean sneak, boolean use) {}

	/** A look from somewhere else than where the player is. */
	private static final class From extends BlockPlaceContext {
		private final float yaw;
		private final Direction[] order;
		private final boolean sneak;

		From(LocalPlayer p, ItemStack item, BlockHitResult hit, float[] look, boolean sneak) {
			super(p, InteractionHand.MAIN_HAND, item, hit);
			this.yaw = look[0];
			this.sneak = sneak;
			Vec3 way = Vec3.directionFromRotation(look[1], look[0]);
			order = Direction.values().clone();
			Arrays.sort(order, Comparator.comparingDouble(d -> -(d.getStepX() * way.x + d.getStepY() * way.y + d.getStepZ() * way.z)));
		}

		@Override
		public Direction getHorizontalDirection() {
			return Direction.fromYRot(yaw);
		}

		@Override
		public float getRotation() {
			return yaw;
		}

		@Override
		public boolean isSecondaryUseActive() {
			return sneak;
		}

		@Override
		public Direction getNearestLookingDirection() {
			return order[0];
		}

		@Override
		public Direction getNearestLookingVerticalDirection() {
			for (Direction d : order) if (d.getAxis() == Direction.Axis.Y) return d;
			return Direction.DOWN;
		}

		@Override
		public Direction[] getNearestLookingDirections() {
			Direction[] out = order.clone();
			if (replacingClickedOnBlock()) return out;
			Direction first = getClickedFace().getOpposite();
			int i = 0;
			while (out[i] != first) i++;
			System.arraycopy(out, 0, out, 1, i);
			out[0] = first;
			return out;
		}
	}

	/** The block a click makes, before anything that stands in the way. */
	private static BlockState made(BlockItem item, From from) {
		if (!from.canPlace()) return null;
		var level = from.getLevel();
		BlockPos pos = from.getClickedPos();
		if (item instanceof StandingAndWallBlockItem both) {
			for (Direction d : from.getNearestLookingDirections()) {
				if (d == both.attachmentDirection.getOpposite()) continue;
				BlockState s = (d == both.attachmentDirection ? both.getBlock() : both.wallBlock).getStateForPlacement(from);
				if (s != null && s.canSurvive(level, pos)) return s;
			}
			return null;
		}
		BlockState s = item.getBlock().getStateForPlacement(from);
		return s != null && s.canSurvive(level, pos) ? s : null;
	}

	/** Whether a click there, looking there, brings the wanted block or a step towards it. */
	static boolean fits(LocalPlayer p, Vec3 eye, Want w, BlockHitResult hit, boolean sneak) {
		float[] look = Camera.angles(eye, hit.getLocation());
		if (!fits(p, w, hit, sneak, look)) return false;
		if (w.strict.isEmpty()) return true;
		// Not where a hair's breadth decides the direction.
		for (int i = -1; i <= 1; i += 2) {
			if (!fits(p, w, hit, sneak, new float[] {look[0] + i * EDGE, look[1]}) || !fits(p, w, hit, sneak, new float[] {look[0], look[1] + i * EDGE})) return false;
		}
		return true;
	}

	private static final float EDGE = 2.5f;

	/**
	 * Whether a click right now does. The server still has the head where it was a tick ago, so both ways to look must
	 * bring the same.
	 */
	static boolean fitsNow(LocalPlayer p, Want w, BlockHitResult hit, boolean sneak) {
		return fits(p, w, hit, sneak, new float[] {p.getYRot(), p.getXRot()}) && fits(p, w, hit, sneak, new float[] {p.yRotLast, p.xRotLast});
	}

	private static boolean fits(LocalPlayer p, Want w, BlockHitResult hit, boolean sneak, float[] look) {
		if (w.fluid) {
			BlockPos on = hit.getBlockPos();
			return (soaks(p, on, p.level().getBlockState(on), w) ? on : on.relative(hit.getDirection())).equals(w.pos);
		}
		if (!(w.state.getBlock().asItem() instanceof BlockItem item)) return false;
		From from = new From(p, new ItemStack(item), hit, look, sneak);
		if (!from.getClickedPos().equals(w.pos)) return false;
		BlockState made = made(item, from);
		return made != null && made != p.level().getBlockState(w.pos) && w.leadsTo(made);
	}

	/** A gate turns around when it is opened from behind. */
	static boolean opensRight(BlockState s, float yaw) {
		return !(s.getBlock() instanceof FenceGateBlock) || s.getValue(FenceGateBlock.OPEN) || Direction.fromYRot(yaw) != s.getValue(FenceGateBlock.FACING).getOpposite();
	}

	/** The click with the smallest turn that brings a wanted block closer, seen from {@code eye}, or null. */
	static Click click(LocalPlayer p, Vec3 eye, Want w) {
		BlockState now = p.level().getBlockState(w.pos);
		if (w.leadsTo(now)) {
			if (!w.needsMore(now)) {
				Vec3 at = Sight.onBlock(p, eye, w.pos, null, hit -> opensRight(now, Camera.angles(eye, hit.getLocation())[0]));
				return at == null ? null : new Click(w, null, at, false, true);
			}
			Click best = null;
			for (Direction d : Direction.values()) best = nearer(p, best, side(p, eye, w, w.pos, now, d));
			return best;
		}
		Click best = null;
		if (w.fluid && soaks(p, w.pos, now, w)) {
			for (Direction d : Direction.values()) best = nearer(p, best, side(p, eye, w, w.pos, now, d));
			return best;
		}
		if (!now.canBeReplaced()) return null;
		for (Direction d : Direction.values()) {
			BlockPos on = w.pos.relative(d);
			BlockState state = p.level().getBlockState(on);
			if (!state.canBeReplaced()) best = nearer(p, best, side(p, eye, w, on, state, d.getOpposite()));
		}
		// Grass or snow there can itself be clicked on. A fluid or a bubble column can't: it has no outline, so the
		// crosshair of whoever holds a block goes through it.
		if (best == null && !now.getShape(p.level(), w.pos).isEmpty()) for (Direction d : Direction.values()) best = nearer(p, best, side(p, eye, w, w.pos, now, d));
		return best;
	}

	private static Click side(LocalPlayer p, Vec3 eye, Want w, BlockPos on, BlockState state, Direction face) {
		boolean sneak = opens(p, state, on);
		Vec3 at = Sight.onBlock(p, eye, on, face, hit -> fits(p, eye, w, hit, sneak));
		return at == null ? null : new Click(w, face, at, sneak, false);
	}

	private static Click nearer(LocalPlayer p, Click a, Click b) {
		return a == null ? b : b == null || Camera.angleTo(p, a.at) <= Camera.angleTo(p, b.at) ? a : b;
	}

	/** Whether a click there would do something else than place, unless sneaking. */
	public static boolean opens(LocalPlayer p, BlockState s, BlockPos pos) {
		if (s.hasBlockEntity() || s.getMenuProvider(p.level(), pos) != null) return true;
		String kind = s.getBlock().getClass().getSimpleName();
		return kind.matches(".*(Door|Gate|Button|Lever|Bed|Cake|Note|Repeater|Comparator|Candle|FlowerPot|Composter|Anvil|Table|Daylight|Respawn|Cauldron|Dragon).*");
	}

	/** Whether a block could be placed with the eyes there. */
	public static boolean possible(LocalPlayer p, Vec3 eye, Want w) {
		return click(p, eye, w) != null;
	}
}
