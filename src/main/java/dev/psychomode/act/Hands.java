package dev.psychomode.act;

import dev.psychomode.engine.ScriptError;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.inventory.AbstractSignEditScreen;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.List;

/** What the character does with its hands. Each looks at its target first and then presses the game's own buttons. */
public final class Hands {
	private Hands() {}

	/** Ticks to get something under the crosshair before giving up. */
	private static final int AIM_TICKS = 40;

	private abstract static class Handy extends Action {
		Handy() {
			super(HANDS);
		}

		@Override
		protected boolean blockedByScreen() {
			return MC.gui.screen() != null;
		}

		/** Looks at a block; true once the crosshair is on it. */
		boolean aimAt(LocalPlayer p, BlockPos pos) {
			BlockHitResult on = Sight.source(p.level().getBlockState(pos)) ? Sight.crosshairSource(p) : Sight.crosshairBlock(p);
			boolean there = on != null && on.getBlockPos().equals(pos);
			if (there && age > 0) return true;
			Vec3 at = Sight.onBlock(p, p.getEyePosition(), pos, null, null);
			if (at == null) {
				if (there) return true;
				if (age > 10) throw new ScriptError("Unreachable", name(p, pos) + " can't be seen or reached from here" + (on == null ? "" : "; " + name(p, on.getBlockPos()) + " is in the way"));
				return false;
			}
			body.camera.aim(this, 10, at);
			return there;
		}

		boolean aimAt(LocalPlayer p, Entity e) {
			return aimAt(p, e, Sight.onEntity(p, e));
		}

		boolean aimAt(LocalPlayer p, Entity e, Vec3 at) {
			if (at == null || p.getEyePosition().distanceTo(at) > p.entityInteractionRange() + 3) return false;
			body.camera.aim(this, 10, at);
			return Sight.crosshairEntity(p) == e;
		}
	}

	static String name(LocalPlayer p, BlockPos pos) {
		return Items.shorten(net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(p.level().getBlockState(pos).getBlock())) + " at " + pos.getX() + " " + pos.getY() + " " + pos.getZ();
	}

	/** Looks somewhere and stays there until the turn is done. */
	public static final class Look extends Action {
		private final Vec3 point;
		private final Integer entity;
		private final float yaw;
		private final float pitch;

		public Look(Vec3 point, Integer entity, float yaw, float pitch) {
			super(HEAD);
			this.point = point;
			this.entity = entity;
			this.yaw = yaw;
			this.pitch = pitch;
		}

		/** At once, so that the head also moves when a script turns it anew each tick. */
		@Override
		protected void begun(LocalPlayer p) {
			aim(p);
		}

		private boolean aim(LocalPlayer p) {
			if (entity == null) return point != null ? body.camera.aim(this, 5, point) : body.camera.turn(this, 5, yaw, pitch);
			Entity e = p.level().getEntity(entity);
			return e != null && body.camera.aim(this, 5, e.getEyePosition());
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (entity != null && p.level().getEntity(entity) == null) throw new ScriptError("Gone", "that entity is gone");
			return aim(p) && body.camera.error(p) < (entity != null ? 3 : 0.5) || age > 60;
		}
	}

	/** Holds keys for a number of ticks. */
	public static final class Press extends Action {
		private final List<String> names;
		private final int ticks;

		public Press(List<String> names, int ticks) {
			super(names.stream().anyMatch(n -> n.equals("attack") || n.equals("use")) ? HANDS | LEGS : LEGS);
			this.names = names;
			this.ticks = ticks;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (age >= ticks) return true;
			names.forEach(body.keys::press);
			return false;
		}
	}

	/** Breaks a block. */
	public static final class Mine extends Handy {
		private final BlockPos pos;
		private final boolean pickTool;
		private final boolean mustDrop;
		private BlockState before;
		private int since;

		public Mine(BlockPos pos, boolean pickTool, boolean mustDrop) {
			this.pos = pos;
			this.pickTool = pickTool;
			this.mustDrop = mustDrop;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			BlockState now = p.level().getBlockState(pos);
			if (before == null) before = now;
			if (now.isAir() || now.getBlock() != before.getBlock() || now.getShape(p.level(), pos).isEmpty()) {
				value = Items.shorten(net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(before.getBlock()));
				return true;
			}
			if (age == 0) {
				if (now.getDestroySpeed(p.level(), pos) < 0 && !p.hasInfiniteMaterials()) throw new ScriptError(name(p, pos) + " can't be broken");
				if (pickTool) {
					Items.Tool tool = Items.bestTool(p, now, pos, mustDrop);
					if (tool == null) throw new ScriptError("NoTool", "no tool here gets a drop from " + name(p, pos));
					Items.hold(p, tool.slot());
				}
			}
			if (!aimAt(p, pos)) {
				if (++since > AIM_TICKS) throw new ScriptError("Unreachable", "could not get the crosshair on " + name(p, pos));
				// The game's pause after a block passes only while the button is held, and nothing breaks during it.
				if (MC.gameMode.destroyDelay > 1) body.keys.holdAttack();
				return false;
			}
			since = 0;
			int drop = Sight.drop(p, pos);
			if (drop > 3) throw new ScriptError("Unsafe", name(p, pos) + " holds you up, and it is " + (drop > 60 ? "a deadly" : "a " + drop + " block") + " fall below");
			body.keys.holdAttack();
			if (age == 0 || !MC.gameMode.isDestroying()) body.keys.clickAttack();
			if (age > 1200) throw new ScriptError("Timeout", "breaking " + name(p, pos) + " took over a minute");
			return false;
		}
	}

	/** Right-clicks a block or an entity; can wait for the menu it opens. */
	public static final class Interact extends Handy {
		private final BlockPos pos;
		private final Integer entity;
		private final boolean menu;
		private final Object item;
		/** Ticks it waits for a menu before it clicks again: longer than a slow server takes, or two would open. */
		private static final int AGAIN = 40;
		private int clicked = -1;
		private int tries;
		private boolean got;

		public Interact(BlockPos pos, Integer entity, boolean menu, Object item) {
			this.pos = pos;
			this.entity = entity;
			this.menu = menu;
			this.item = item;
		}

		@Override
		protected boolean blockedByScreen() {
			return clicked < 0 && super.blockedByScreen();
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (clicked >= 0) {
				if (!menu) return got = age > clicked + 1;
				if (p.containerMenu != p.inventoryMenu) return got = ready(p) || age > clicked + 60;
				if (age < clicked + AGAIN) return false;
				if (++tries >= 3) throw new ScriptError("NoMenu", "no menu opened");
				clicked = -1;
				return false;
			}
			if (age == 0 && item != null) Items.hold(p, item);
			boolean there;
			if (entity != null) {
				Entity e = p.level().getEntity(entity);
				if (e == null) throw new ScriptError("Gone", "that entity is gone");
				there = aimAt(p, e);
			} else {
				there = aimAt(p, pos);
			}
			if (there && !p.isUsingItem()) {
				body.keys.clickUse();
				body.opens(this, menu);
				clicked = age;
			} else if (age > AIM_TICKS * (tries + 1)) {
				throw new ScriptError("Unreachable", "could not get the crosshair on " + (entity != null ? "that entity" : name(p, pos)));
			}
			return false;
		}

		@Override
		protected void ended() {
			if (!got) body.unwanted(this);
		}

		/** The server fills a menu just after it opens it. */
		private int filled = -1;

		private boolean ready(LocalPlayer p) {
			if (p.containerMenu instanceof MerchantMenu m && m.getOffers().isEmpty()) return false;
			if (filled < 0) filled = age;
			return age >= filled + 2;
		}
	}

	/** Writes on a sign. */
	public static final class Write extends Action {
		private final Interact open;
		private final List<String> lines;
		private int since = -1;

		public Write(BlockPos pos, List<String> lines) {
			super(HANDS);
			this.open = new Interact(pos, null, false, null);
			this.lines = lines;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (since < 0) {
				adopt(open);
				body.signs = 0;
				if (runChild(open, p)) since = age;
				return false;
			}
			if (MC.gui.screen() instanceof AbstractSignEditScreen s) {
				int i = 0;
				for (var w : s.children()) if (w instanceof EditBox line && i < 4) line.setValue(i < lines.size() ? lines.get(i++) : "");
				s.onClose();
				return true;
			}
			if (age > since + 30) throw new ScriptError("Refused", "that sign can't be written on");
			return false;
		}

		@Override
		protected void ended() {
			body.camera.free(open);
		}
	}

	/** Hits an entity when the weapon is charged. */
	public static final class Attack extends Handy {
		private final int entity;
		private final boolean charge;

		public Attack(int entity, boolean charge) {
			this.entity = entity;
			this.charge = charge;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			Entity e = p.level().getEntity(entity);
			if (e == null || !e.isAlive()) {
				value = false;
				return true;
			}
			if (p.isUsingItem()) return false;
			Vec3 at = Sight.onEntity(p, e);
			boolean there = aimAt(p, e, at == null ? null : Sight.level(p, e, at));
			if (there && (!charge || p.getAttackStrengthScale(0.5f) >= 0.95f)) {
				if (e instanceof LivingEntity l && l.hurtTime > 8) return false;
				body.keys.clickAttack();
				return true;
			}
			if (age > AIM_TICKS) throw new ScriptError("Unreachable", "could not hit it from here");
			return false;
		}
	}

	/** Holds the use button with an item: eating, drinking, drawing a bow. */
	public static final class Use extends Action {
		private final Object item;
		private final int ticks;
		private boolean used;

		public Use(Object item, int ticks) {
			super(HANDS);
			this.item = item;
			this.ticks = ticks;
		}

		@Override
		protected boolean blockedByScreen() {
			return MC.gui.screen() != null;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (age == 0 && item != null) Items.hold(p, item);
			if (ticks == 0) {
				body.keys.clickUse();
				return true;
			}
			boolean using = p.isUsingItem();
			if (!used && !using) {
				// The same button opens a chest or talks to a villager: sneaking leaves the one alone, looking away the other.
				body.opens(this, false);
				BlockHitResult on = Sight.crosshairBlock(p);
				if (on != null && Placing.opens(p, p.level().getBlockState(on.getBlockPos()), on.getBlockPos())) {
					body.keys.sneak();
					if (!p.isShiftKeyDown()) return false;
				}
				if (ticks < 0 && age < 20 && Sight.crosshairEntity(p) != null) {
					body.camera.turn(this, 10, p.getYRot(), -60);
					return false;
				}
			}
			if (used && !using || ticks > 0 && age >= ticks || age > 200) {
				value = used;
				return true;
			}
			used |= using;
			if (age > 30 && !used) throw new ScriptError("that can't be used now");
			body.keys.holdUse();
			return false;
		}
	}
}
