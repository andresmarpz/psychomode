package dev.psychomode.act;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.AbstractSignEditScreen;
import net.minecraft.client.player.LocalPlayer;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.Iterator;
import java.util.List;

/**
 * The character, shared by all scripts. One script holds it at a time: by {@code body.take}, or for as long as an
 * action of its runs. A script with a higher priority interrupts one with a lower: that one stands still until the
 * character is back. Scripts that wait for one another, by {@code scripts.call}, hold it together.
 */
public final class Body {
	public final Keys keys = new Keys();
	public final Camera camera = new Camera();

	private static final class Hold {
		final Run run;
		final int priority;
		/** Who has taken it by {@code body.take}, once for each time; empty when only actions hold it. */
		final List<Run> taken = new ArrayList<>();
		final List<Action> actions = new ArrayList<>();

		Hold(Run run, int priority) {
			this.run = run.root();
			this.priority = priority;
		}

		boolean by(Run other) {
			return run == other.root();
		}
	}

	private record Taking(Run run, int priority, long call) {}

	private static final Minecraft MC = Minecraft.getInstance();

	private Hold holder;
	private final Deque<Hold> interrupted = new ArrayDeque<>();
	private final List<Taking> taking = new ArrayList<>();
	private final List<Action> waiting = new ArrayList<>();
	private boolean paused;
	private boolean blocked;
	/** Ticks in which a sign a script has placed may ask for its text; it stays empty. */
	int signs;

	/** Whether a script is moving the character right now. */
	public boolean active() {
		return holder != null && !paused && !holder.actions.isEmpty();
	}

	/** The holder waits for the player to close a screen. */
	public boolean blocked() {
		return blocked && MC.gui.screen() != null;
	}

	/** What a script's hands and legs are doing, or an empty text. */
	public String doing(Run run) {
		if (holder == null || !holder.by(run)) return "";
		return holder.actions.stream().filter(a -> a.run == run).map(Action::toString).collect(java.util.stream.Collectors.joining(", "));
	}

	public Run holder() {
		return holder == null ? null : holder.run;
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
		if (holder != null && holder.by(run)) {
			holder.taken.add(run);
			return true;
		}
		if (holder == null || priority > holder.priority) {
			if (holder != null) interrupt();
			holder = new Hold(run, priority);
			holder.taken.add(run);
			return true;
		}
		taking.add(new Taking(run, priority, call));
		return Engine.PENDING;
	}

	private void interrupt() {
		letGo();
		interrupted.push(holder);
		holder.run.hold(true);
	}

	public void free(Run run) {
		if (holder != null && holder.taken.remove(run)) settle();
	}

	/** Passes the character on when its holder is done with it. */
	private void settle() {
		if (holder != null && (!holder.taken.isEmpty() || !holder.actions.isEmpty())) return;
		if (holder != null) letGo();
		holder = null;
		Taking best = null;
		for (Taking t : taking) if (best == null || t.priority > best.priority) best = t;
		if (!interrupted.isEmpty() && (best == null || best.priority <= interrupted.peek().priority)) {
			holder = interrupted.pop();
			holder.run.hold(false);
		} else if (best != null) {
			taking.remove(best);
			holder = new Hold(best.run, best.priority);
			holder.taken.add(best.run);
			Engine.resolve(best.call, true);
		} else if (!waiting.isEmpty()) {
			Action first = waiting.removeFirst();
			start(first.run, first.call, first);
		}
	}

	/** Starts an action, now or when the character is free. */
	public Object start(Run run, long call, Action action) {
		action.run = run;
		action.call = call;
		action.body = this;
		if (holder == null) holder = new Hold(run, 0);
		if (!holder.by(run)) {
			waiting.add(action);
			return Engine.PENDING;
		}
		for (Action other : List.copyOf(holder.actions)) {
			if ((other.uses & action.uses) != 0) end(other, new ScriptError("Replaced", "replaced by a newer action"));
		}
		holder.actions.add(action);
		if (MC.player != null) action.begun(MC.player);
		return Engine.PENDING;
	}

	private void end(Action action, Object result) {
		if (holder == null || !holder.actions.remove(action)) return;
		camera.free(action);
		action.ended();
		Engine.resolve(action.call, result);
	}

	/** The script stopped waiting for this call. */
	public void cancel(long call) {
		taking.removeIf(t -> t.call == call);
		waiting.removeIf(a -> a.call == call);
		if (holder != null) drop(holder, call);
		interrupted.forEach(h -> drop(h, call));
	}

	private void drop(Hold hold, long call) {
		for (Iterator<Action> it = hold.actions.iterator(); it.hasNext();) {
			Action a = it.next();
			if (a.call == call) {
				it.remove();
				camera.free(a);
				a.ended();
			}
		}
	}

	/** The script ended: whatever it held is free. */
	public void forget(Run run) {
		taking.removeIf(t -> t.run == run);
		waiting.removeIf(a -> a.run == run);
		interrupted.removeIf(h -> {
			forget(h, run);
			return h.run == run;
		});
		if (holder != null && holder.by(run)) {
			forget(holder, run);
			settle();
		}
	}

	private void forget(Hold hold, Run run) {
		hold.taken.removeIf(r -> r == run);
		hold.actions.removeIf(a -> {
			if (a.run != run) return false;
			camera.free(a);
			a.ended();
			return true;
		});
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
		if (holder == null) {
			coast(p);
			return;
		}
		coasting = 12;
		recent = holder.run;
		keys.clear();
		Hold current = holder;
		for (Action a : List.copyOf(current.actions)) {
			if (holder != current || !current.actions.contains(a)) continue;
			if (p == null) {
				end(a, new ScriptError("NoWorld", "not in a world"));
				continue;
			}
			if (p.isDeadOrDying()) {
				end(a, new ScriptError("Died", "the character died"));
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
				if (done) end(a, a.value);
			} catch (ScriptError e) {
				end(a, e);
			} catch (RuntimeException e) {
				dev.psychomode.Psychomode.LOG.error("an action failed", e);
				end(a, e);
			}
		}
		if (holder == current) {
			if (p != null) reflexes(p, !keys.walks());
			keys.apply();
		}
		settle();
		if (holder == null) coast(p);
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
		// A script that waits between two actions still looks after the body, unless the player moves it.
		boolean waits = recent != null && recent.alive() && p != null && !p.isDeadOrDying() && MC.gui.screen() == null && !keys.playerMoves();
		if (coasting == 0 && !waits && !reflex) return;
		boolean before = reflex;
		reflex = false;
		keys.clear();
		if (p != null && (coasting > 1 || waits)) reflex = reflexes(p, true);
		if (coasting > 0 || before || reflex) keys.apply();
		if (coasting > 0) coasting--;
	}

	/** The script that moved last. */
	private Run recent;
	private boolean reflex;

	/** Not over an edge, and up for air, whatever else it is busy with. True when something had to be done. */
	private boolean reflexes(LocalPlayer p, boolean stands) {
		boolean slides = stands && Sight.slidesOff(p), breath = p.isUnderWater() && p.getAirSupply() < p.getMaxAirSupply() / 2;
		if (slides) keys.sneak();
		if (breath) keys.jump();
		return slides || breath;
	}

	public void frame(LocalPlayer p, float partial, double dt) {
		if (!paused && Minecraft.getInstance().gui.screen() == null) camera.frame(p, partial, dt);
	}
}
