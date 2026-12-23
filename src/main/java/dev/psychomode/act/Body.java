package dev.psychomode.act;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.AbstractSignEditScreen;
import net.minecraft.client.player.LocalPlayer;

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
		if (paused) letGo();
	}

	private void letGo() {
		keys.release();
		camera.stop();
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

	/** Ends all that a script does with the character. */
	public void halt(Run run) {
		turns.halt(run);
	}

	/** The script stopped waiting for this call. */
	public void cancel(long call) {
		turns.cancel(call);
	}

	/** The script ended: whatever it held is free. */
	public void forget(Run run) {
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
		keys.clear();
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
				if (ownMenu(p)) p.closeContainer();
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
		if (p != null && !keys.walks() && Sight.slidesOff(p)) keys.sneak();
		keys.apply();
		turns.settle();
		if (turns.holder() == null) coast(p);
	}

	/** Ticks in which a menu that opens is there because a script clicked. */
	private int opening;
	private int menu = -1;

	void opens() {
		opening = 40;
	}

	private void watchMenu(LocalPlayer p) {
		if (p == null || p.containerMenu == p.inventoryMenu) menu = -1;
		else if (opening > 0) {
			menu = p.containerMenu.containerId;
			opening = 0;
		}
		if (opening > 0) opening--;
	}

	/** Whether the menu that is open was opened by a script, so that it may be closed when the hands are needed. */
	private boolean ownMenu(LocalPlayer p) {
		return menu >= 0 && p.containerMenu.containerId == menu && MC.gui.screen() instanceof AbstractContainerScreen;
	}

	private int coasting;

	/** Lets go of everything, but not while the last steps would still carry it over an edge. */
	private void coast(LocalPlayer p) {
		if (coasting == 0) return;
		keys.clear();
		if (--coasting > 0 && p != null && Sight.slidesOff(p)) keys.sneak();
		keys.apply();
	}

	public void frame(LocalPlayer p, float partial, double dt) {
		if (!paused && Minecraft.getInstance().gui.screen() == null) camera.frame(p, partial, dt);
	}
}
