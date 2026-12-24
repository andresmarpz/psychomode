package dev.psychomode.act;

import dev.psychomode.Config;
import dev.psychomode.act.Placing.Click;
import dev.psychomode.act.Placing.Want;
import dev.psychomode.engine.ScriptError;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.SignBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Places blocks in the order they are given, each as soon as it can be: also while walking, so a wall grows under a
 * script that walks along it. It ends when all are there, or when nothing more can be placed for a while.
 */
public final class Build extends Action {
	/** So many of the next blocks are looked at for the one with the smallest turn. */
	private static final int AHEAD = 4;
	private static final int ANY = 10;
	/** Degrees that being one further down the list counts. */
	private double order = 12;
	private int ahead = AHEAD;

	private final List<Want> left;
	private final int total;
	private final int patience;
	private boolean one;
	/** Not to be placed for now. */
	private Predicate<BlockPos> later = b -> false;
	private Click click;
	private int clickSince;
	private int nextClick;
	private int lastProgress;
	private int placed;
	private final Set<String> missing = new LinkedHashSet<>();
	private final Set<String> refused = new LinkedHashSet<>();

	/** @param patience ticks without progress before it gives up */
	public Build(List<Want> wants, int patience) {
		super(HANDS);
		this.left = new ArrayList<>(wants);
		this.total = wants.size();
		this.patience = patience;
		this.one = wants.size() == 1;
	}

	/** Reports what is left, even if it is a single block, where otherwise that is an error. */
	public Build many() {
		one = false;
		return this;
	}

	/** Leaves some for later, as long as this says so. */
	public Build later(Predicate<BlockPos> later) {
		this.later = later;
		return this;
	}

	/** Rather with small turns than in the order they were given. */
	public Build anyOrder() {
		order = 1.5;
		ahead = ANY;
		return this;
	}

	public int placed() {
		return placed;
	}

	@Override
	protected boolean blockedByScreen() {
		return MC.gui.screen() != null;
	}

	@Override
	protected boolean tick(LocalPlayer p) {
		// Leaning over an edge.
		if ((click == null || !click.use()) && p.onGround() && p.level().getBlockState(BlockPos.containing(p.getX(), p.getY() - 0.1, p.getZ())).getCollisionShape(p.level(), p.blockPosition()).isEmpty()) body.keys.sneak();
		Vec3 eye = p.getEyePosition();
		int before = left.size();
		// Ones that are there by now, wherever they came from; only near ones can have changed.
		left.removeIf(w -> (age == 0 || w.pos.distToCenterSqr(eye) < 400) && w.is(p.level().getBlockState(w.pos)));
		if (left.size() < before && age > 0) {
			placed += before - left.size();
			lastProgress = age;
		}
		if (left.isEmpty()) return finish(p);
		if (click != null && (!left.contains(click.want()) || age - clickSince > 14)) {
			if (left.contains(click.want())) {
				click.want().retryAt = age + 10;
				// It aims, but never gets to click.
				if (patience < 200 && age - lastProgress > patience + 50) return finish(p);
			}
			click = null;
		}
		if (click == null) {
			click = choose(p, eye);
			clickSince = age;
		}
		if (click == null) return age - lastProgress > patience && finish(p);
		if (!click.use()) {
			int slot = Items.find(p, s -> s.getItem() == Placing.item(click.want().state));
			if (slot < 0) {
				// The last one went into the block before.
				click = null;
				return false;
			}
			Items.hold(p, slot);
		}
		if (click.sneak()) body.keys.sneak();
		body.camera.aim(this, 10, click.at());
		if (age < nextClick || click.sneak() != p.isShiftKeyDown() && (click.sneak() || click.use()) || p.isUsingItem()) return false;
		BlockHitResult hit = Sight.crosshairBlock(p);
		if (hit == null || !(click.use() ? hit.getBlockPos().equals(click.want().pos) && Placing.opensRight(p.level().getBlockState(hit.getBlockPos()), p.getYRot()) && Placing.opensRight(p.level().getBlockState(hit.getBlockPos()), p.yRotLast) : Placing.fitsNow(p, click.want(), hit, click.sneak()))) return false;
		body.keys.clickUse();
		nextClick = age + Math.max(1, Math.round(20f / Config.get().placesPerSecond));
		clicked(p, click.want());
		// The game places it later in this tick; the next one is chosen meanwhile, so the head never stops.
		click = null;
		return false;
	}

	private void clicked(LocalPlayer p, Want w) {
		if (w.state.getBlock() instanceof SignBlock) body.signs = 40;
		w.retryAt = age + 4;
		BlockState now = p.level().getBlockState(w.pos);
		if (now != w.last) w.tries = 0;
		w.last = now;
		if (++w.tries <= 10) return;
		if (one) throw new ScriptError("Refused", "the server does not let " + name(w) + " be placed");
		refused.add(name(w));
		left.remove(w);
	}

	@Override
	public String toString() {
		return "placing blocks (" + placed + " of " + total + (click == null ? "" : ", now " + name(click.want())) + ")";
	}

	private static String item(Want w) {
		return Items.id(new ItemStack(Placing.item(w.state)));
	}

	private static String name(Want w) {
		return item(w) + " at " + w.pos.getX() + " " + w.pos.getY() + " " + w.pos.getZ();
	}

	private boolean finish(LocalPlayer p) {
		if (one && !left.isEmpty()) {
			if (!missing.isEmpty()) throw new ScriptError("NoItem", "no " + missing.iterator().next() + " in the inventory");
			throw new ScriptError("Unreachable", name(left.getFirst()) + " can't be placed from here: " + why(p, left.getFirst()));
		}
		if (one) return true;
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("placed", placed);
		out.put("left", left.size() + refused.size());
		out.put("total", total);
		out.put("missing", missing);
		out.put("refused", refused);
		value = out;
		return true;
	}

	private static String why(LocalPlayer p, Want w) {
		BlockState now = p.level().getBlockState(w.pos);
		if (!now.canBeReplaced() && !w.leadsTo(now)) return "there is " + Hands.name(p, w.pos);
		if (new AABB(w.pos).intersects(p.getBoundingBox())) return "you stand in it";
		if (w.pos.distToCenterSqr(p.getEyePosition()) > 36) return "it is too far away";
		return "no side of a neighbour that can be clicked gives it" + (w.strict.isEmpty() ? "" : " with that direction");
	}

	/** The first block, in order, that can be placed right now; among the next few, the one with the smallest turn. */
	private Click choose(LocalPlayer p, Vec3 eye) {
		double reach = p.blockInteractionRange() + 1;
		Click best = null;
		double least = Double.MAX_VALUE;
		int seen = 0;
		missing.clear();
		for (Want w : left) {
			if (w.retryAt > age || later.test(w.pos) || w.pos.distToCenterSqr(eye) > reach * reach) continue;
			BlockState now = p.level().getBlockState(w.pos);
			boolean started = w.leadsTo(now);
			if (!started && !now.canBeReplaced()) continue;
			if (!(started && !w.needsMore(now)) && Items.find(p, s -> s.getItem() == Placing.item(w.state)) < 0) {
				missing.add(item(w));
				continue;
			}
			if (!started && inTheWay(p, w)) continue;
			Click c = Placing.click(p, eye, w);
			if (c == null) {
				w.retryAt = age + 2;
				continue;
			}
			double turn = Camera.angleTo(p, c.at()) + seen * order;
			if (turn < least) {
				least = turn;
				best = c;
			}
			if (++seen == ahead) break;
		}
		return best;
	}

	private static boolean inTheWay(LocalPlayer p, Want w) {
		var shape = w.state.getCollisionShape(p.level(), w.pos);
		return !shape.isEmpty() && p.level().getEntities(null, shape.bounds().move(w.pos)).stream().anyMatch(e -> e.blocksBuilding);
	}
}
