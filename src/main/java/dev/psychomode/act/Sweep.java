package dev.psychomode.act;

import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.util.Mth;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Breaks many blocks, each as soon as it is within reach: also while walking, so a field is harvested by who walks along
 * it. The button is held while the view goes from one to the next, but only on these blocks. It ends when all are gone, or
 * when nothing more can be broken for a while.
 */
public final class Sweep extends Action {
	/** So many of the next blocks are looked at for the one with the smallest turn. */
	private static final int AHEAD = 6;
	/** Degrees that being one further down the list counts. */
	private static final double ORDER = 3;
	/** Degrees that going on the way the view already moves is worth, so that it does not go to and fro. */
	private static final double ONWARD = 8;
	/** Ticks to get one under the crosshair before another is tried. */
	private static final int AIM_TICKS = 6;

	/** What is left, and what was there at first: something else there is not to be broken. */
	private final Map<BlockPos, Block> left = new LinkedHashMap<>();
	private final Map<BlockPos, Integer> later = new LinkedHashMap<>();
	private final List<BlockPos> blocks;
	private final int patience;
	private final boolean pickTool;
	private BlockPos next;
	private int since;
	private int lastProgress;
	private int mined;

	/** @param patience ticks without progress before it gives up */
	public Sweep(List<BlockPos> blocks, int patience, boolean pickTool) {
		super(HANDS);
		this.blocks = List.copyOf(blocks);
		this.patience = patience;
		this.pickTool = pickTool;
	}

	@Override
	protected boolean blockedByScreen() {
		return MC.gui.screen() != null;
	}

	@Override
	protected boolean tick(LocalPlayer p) {
		if (age == 0) for (BlockPos b : blocks) if (!p.level().getBlockState(b).isAir()) left.put(b, p.level().getBlockState(b).getBlock());
		int before = left.size();
		left.entrySet().removeIf(e -> !p.level().getBlockState(e.getKey()).is(e.getValue()));
		if (left.size() < before) {
			mined += before - left.size();
			lastProgress = age;
		}
		if (left.isEmpty() || age - lastProgress > patience) return finish();

		if (next != null && (!left.containsKey(next) || age - since > AIM_TICKS && !MC.gameMode.isDestroying())) {
			if (left.containsKey(next)) later.put(next, age + 10);
			next = null;
		}
		Vec3 eye = p.getEyePosition(), at = next == null ? null : Sight.onBlock(p, eye, next, null, null);
		if (at == null) {
			next = choose(p, eye);
			since = age;
			if (next == null) return false;
			at = Sight.onBlock(p, eye, next, null, null);
			if (at == null) return false;
		}
		body.camera.aim(this, 10, at);

		BlockHitResult on = Sight.crosshairBlock(p);
		if (on == null || !left.containsKey(on.getBlockPos()) || Sight.drop(p, on.getBlockPos()) > 3) {
			// The game's pause after a block passes only while the button is held, and nothing breaks during it.
			if (MC.gameMode.destroyDelay > 1) body.keys.holdAttack();
			return false;
		}
		BlockState s = p.level().getBlockState(on.getBlockPos());
		// What breaks at a touch does so with anything in the hand.
		if (pickTool && s.getDestroySpeed(p.level(), on.getBlockPos()) > 0 && !MC.gameMode.isDestroying()) {
			Items.Tool tool = Items.bestTool(p, s, on.getBlockPos(), false);
			if (tool != null) Items.hold(p, tool.slot());
		}
		if (MC.gameMode.isDestroying()) lastProgress = age;
		body.keys.holdAttack();
		if (!MC.gameMode.isDestroying()) body.keys.clickAttack();
		return false;
	}

	/** Among the next few that can be broken right now, the one with the smallest turn. */
	private BlockPos choose(LocalPlayer p, Vec3 eye) {
		double reach = p.blockInteractionRange() + 1, least = Double.MAX_VALUE;
		BlockPos best = null;
		int seen = 0;
		for (BlockPos b : left.keySet()) {
			if (b.distToCenterSqr(eye) > reach * reach || later.getOrDefault(b, 0) > age) continue;
			if (p.level().getBlockState(b).getDestroySpeed(p.level(), b) < 0 || Sight.drop(p, b) > 3) continue;
			if (pickTool && lacksTool(p, b)) continue;
			Vec3 at = Sight.onBlock(p, eye, b, null, null);
			if (at == null) continue;
			double turn = Camera.angleTo(p, at) + seen * ORDER;
			float moves = Mth.wrapDegrees(p.getYRot() - p.yRotO), needs = Mth.wrapDegrees(Camera.angles(eye, at)[0] - p.getYRot());
			if (Math.abs(moves) > 0.5 && moves * needs > 0) turn -= ONWARD;
			if (turn < least) {
				least = turn;
				best = b;
			}
			if (++seen == AHEAD) break;
		}
		return best;
	}

	/** Whether it would give nothing, as nobody has the tool for it. */
	private static boolean lacksTool(LocalPlayer p, BlockPos b) {
		BlockState s = p.level().getBlockState(b);
		return s.requiresCorrectToolForDrops() && Items.bestTool(p, s, b, true) == null;
	}

	private boolean finish() {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("mined", mined);
		out.put("left", left.size());
		value = out;
		return true;
	}

	@Override
	public String toString() {
		return "breaking blocks (" + mined + " of " + (mined + left.size()) + ")";
	}
}
