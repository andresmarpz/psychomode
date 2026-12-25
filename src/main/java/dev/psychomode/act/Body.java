package dev.psychomode.act;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractSignEditScreen;
import net.minecraft.client.gui.screens.inventory.MenuAccess;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.List;

/** The character, shared by all scripts; {@link Turns} says whose it is. */
public final class Body {
	public final Keys keys = new Keys();
	public final Camera camera = new Camera();

	private static final Minecraft MC = Minecraft.getInstance();

	private final Turns<Run, Action> turns = new Turns<>() {
		@Override
		protected Run root(Run run) {
			return run.root();
		}

		@Override
		protected Run run(Action action) {
			return action.run;
		}

		@Override
		protected long call(Action action) {
			return action.call;
		}

		@Override
		protected int uses(Action action) {
			return action.uses;
		}

		@Override
		protected void still(Run root, boolean still) {
			root.hold(still);
		}

		@Override
		protected void resolve(long call, Object result) {
			Engine.resolve(call, result);
		}

		@Override
		protected void begun(Action action) {
			if (MC.player != null) action.begun(MC.player);
		}

		@Override
		protected void ended(Action action) {
			camera.free(action);
			action.ended();
		}

		@Override
		protected void letGo() {
			Body.this.letGo();
		}
	};
	private final Surface surface = new Surface();
	private boolean paused;
	private boolean blocked;
	/** Ticks in which a sign a script has placed may ask for its text; it stays empty. */
	int signs;

	/** Whether a script is moving the character right now. */
	public boolean active() {
		return !paused && !turns.actions().isEmpty();
	}

	/** The holder waits for the player to close a screen. */
	public boolean blocked() {
		return blocked && MC.gui.screen() != null;
	}

	/** What a script's hands and legs are doing, or an empty text. */
	public String doing(Run run) {
		return turns.actions().stream().filter(a -> a.run == run).map(Action::toString).collect(java.util.stream.Collectors.joining(", "));
	}

	public Run holder() {
		return turns.holder();
	}

	/** The player has the controls: everything stands still until this is called with false. */
	public void pause(boolean paused) {
		this.paused = paused;
		if (!paused) return;
		surface.stop(camera);
		letGo();
		// The mouse is theirs at once.
		camera.stop();
	}

	/** Nobody has it any more. The view comes to rest by itself, as it does after each action. */
	private void letGo() {
		keys.release();
		camera.rest();
	}

	// ---------- who holds it ----------

	public Object take(Run run, int priority, long call) {
		return turns.take(run, priority, call);
	}

	public void free(Run run) {
		turns.free(run);
	}

	/** Starts an action, now or when the character is free. */
	public Object start(Run run, long call, Action action) {
		action.run = run;
		action.call = call;
		action.body = this;
		return turns.start(action);
	}

	/** The script stopped waiting for this call. */
	public void cancel(long call) {
		turns.cancel(call);
	}

	/**
	 * The script ended: whatever it held is free. One that was stopped or failed closes its menu too. After a normal end it
	 * stays, as whoever called the script may go on with it.
	 */
	public void forget(Run run) {
		LocalPlayer p = MC.player;
		if (menuOf == run && run.state() != Run.State.DONE && p != null && ownMenu(p)) Menus.close(p);
		for (Opening o : openings) if (o.by.run == run) o.wanted = false;
		turns.forget(run);
	}

	// ---------- time ----------

	/** Before the game's tick: actions press the keys the game then reads. */
	public void tick() {
		LocalPlayer p = Minecraft.getInstance().player;
		if (signs > 0) {
			signs--;
			if (MC.gui.screen() instanceof AbstractSignEditScreen s) s.onClose();
		}
		watchMenu(p);
		blocked = false;
		if (paused) return;
		if (turns.holder() == null) {
			coast(p);
			return;
		}
		coasting = 12;
		Run holder = turns.holder();
		// One in the background only borrows the character: in between it is the player's.
		if (!holder.background) recent = holder;
		keys.clear();
		// Short of air under a ceiling: what runs stands still until it has breathed.
		if (p != null && surface.tick(p, this)) {
			keys.apply();
			turns.settle();
			return;
		}
		for (Action a : turns.actions()) {
			// One before it may have ended it.
			if (!turns.runs(a)) continue;
			if (p == null) {
				turns.end(a, new ScriptError("NoWorld", "not in a world"));
				continue;
			}
			if (p.isDeadOrDying()) {
				turns.end(a, new ScriptError("Died", "the character died"));
				continue;
			}
			if (a.blockedByScreen()) {
				if (ownMenu(p)) Menus.close(p);
				blocked = true;
				continue;
			}
			try {
				boolean done = a.tick(p);
				a.age++;
				if (done) turns.end(a, a.value);
			} catch (ScriptError e) {
				turns.end(a, e);
			} catch (RuntimeException e) {
				dev.psychomode.Psychomode.LOG.error("an action failed", e);
				turns.end(a, e);
			}
		}
		if (p != null) reflexes(p, !keys.walks());
		keys.apply();
		turns.settle();
		if (turns.holder() == null) coast(p);
	}

	/** A click of a script that a menu may still come of. */
	private static final class Opening {
		final Action by;
		/** Whether it was made for a menu, and not to open a door or eat. */
		final boolean menu;
		int until;
		/** Another click of the same action got its menu, so this one will too. */
		boolean answered;
		boolean wanted = true;

		Opening(Action by, boolean menu) {
			this.by = by;
			this.menu = menu;
		}
	}

	/** How long the answer to a click may take, in ticks. */
	private static final int LATEST = 200;
	private final List<Opening> openings = new ArrayList<>();
	/** The menu that is open, and the one of a script; -1 for none. */
	private int open = -1;
	private int menu = -1;
	/** Whose that is. */
	private Run menuOf;

	/** A menu that opens from now on may be there because this action clicked. */
	void opens(Action by, boolean menu) {
		Opening last = openings.isEmpty() ? null : openings.getLast();
		// One that holds the button says so each tick.
		if (menu || last == null || last.by != by) openings.add(last = new Opening(by, menu));
		last.until = LATEST;
	}

	/** Nobody waits any more for what this action opened. */
	void unwanted(Action by) {
		for (Opening o : openings) if (o.by == by) o.wanted = false;
	}

	/**
	 * With a slow server menus come late, and two when a click was repeated: all of them are the script's own. One that
	 * nobody waits for any more is closed again, or it would hold up the hands of every script.
	 */
	private void watchMenu(LocalPlayer p) {
		// What opens after the player has clicked is theirs.
		if (p == null || keys.playerUses()) openings.clear();
		openings.removeIf(o -> --o.until < 0);
		if (p == null || p.containerMenu == p.inventoryMenu) {
			if (menu >= 0) for (Opening o : openings) if (o.answered) o.wanted = false;
			open = menu = -1;
			menuOf = null;
			return;
		}
		if (p.containerMenu.containerId == open) return;
		open = p.containerMenu.containerId;
		menu = -1;
		menuOf = null;
		Opening from = opened();
		if (from == null) return;
		openings.remove(from);
		for (Opening o : openings) if (o.by == from.by) o.answered = true;
		menu = open;
		menuOf = from.by.run;
		if (from.wanted) return;
		p.closeContainer();
		open = menu = -1;
		menuOf = null;
	}

	/** The click a new menu came of. The server answers in order, but some clicks never get an answer. */
	private Opening opened() {
		for (Opening o : openings) if (o.menu && (o.wanted || o.answered)) return o;
		for (Opening o : openings) if (o.menu) return o;
		return openings.isEmpty() ? null : openings.getFirst();
	}

	/** Whether the menu that is open was opened by a script, so that it may be closed when the hands are needed. */
	public boolean ownMenu(LocalPlayer p) {
		return menu >= 0 && p.containerMenu.containerId == menu && MC.gui.screen() instanceof MenuAccess<?>;
	}

	private int coasting;

	/** Lets go of everything, but not while the last steps would still carry it over an edge. */
	private void coast(LocalPlayer p) {
		// A script that waits between two actions still looks after the body, unless the player moves it.
		// Their keys come first, also right after its last action.
		boolean theirs = keys.playerMoves();
		boolean waits = recent != null && recent.alive() && p != null && !p.isDeadOrDying() && MC.gui.screen() == null;
		if (coasting == 0 && (!waits || theirs) && !reflex) return;
		boolean before = reflex;
		reflex = false;
		keys.clear();
		if (p != null && !theirs && (coasting > 1 || waits)) reflex = surface.tick(p, this) || reflexes(p, true);
		else surface.stop(camera);
		if (coasting > 0 || before || reflex) keys.apply();
		if (coasting > 0) coasting--;
	}

	/** The script that moved last. */
	private Run recent;
	private boolean reflex;

	/** Not over an edge, out of a waterfall, and up for air, whatever else it is busy with. True when something had to be done. */
	private boolean reflexes(LocalPlayer p, boolean stands) {
		if (Sight.inWaterfall(p)) {
			// Swimming only keeps it hanging in there until it drowns: aside where there is a floor, or else down with the water.
			keys.clear();
			Vec3 out = Sight.besideWaterfall(p);
			if (out != null) keys.walk(p, out.x - p.getX(), out.z - p.getZ());
			else if (Sight.lavaBelow(p)) keys.jump();
			else keys.sneak();
			return true;
		}
		boolean slides = stands && Sight.slidesOff(p), breath = breathes(p, stands && !keys.sneaks());
		if (slides) keys.sneak();
		if (breath) keys.jump();
		return slides || breath;
	}

	/** Under a ceiling it rises no further: so many ticks of that, and it lets go. */
	private static final int HELD_UNDER = 40;
	/** Whether it is on the way up for air, which lasts until the lungs are full. */
	private boolean breathing;
	/** How high it has come with its head under water, and when that was. */
	private double rose;
	private int roseAt;
	/** Where there was no air above; null when nowhere. */
	private Vec3 ceiling;

	/**
	 * Whether to hold jump for air: from half a breath on, and on to a full one while nothing else moves it. Else the bob
	 * of the water decides whether it floats or sinks. A walk or a sneak may dive again with more than half.
	 */
	private boolean breathes(LocalPlayer p, boolean idle) {
		boolean under = p.isUnderWater(), low = under && p.getAirSupply() < p.getMaxAirSupply() / 2;
		if (!p.isInWater() || p.getAirSupply() >= p.getMaxAirSupply()) {
			breathing = false;
			ceiling = null;
			return false;
		}
		if (ceiling != null && Math.hypot(p.getX() - ceiling.x, p.getZ() - ceiling.z) > 1) ceiling = null;
		if (low && !breathing) {
			breathing = true;
			rose = p.getY();
			roseAt = p.tickCount;
		}
		if (!breathing || ceiling != null) return false;
		if (!under || p.getY() > rose + 0.05) {
			rose = p.getY();
			roseAt = p.tickCount;
		} else if (p.tickCount - roseAt > HELD_UNDER) {
			ceiling = p.position();
			return false;
		}
		return low || idle;
	}

	public void frame(LocalPlayer p, float partial, double dt) {
		if (!paused && Minecraft.getInstance().gui.screen() == null) camera.frame(p, partial, dt);
	}
}
