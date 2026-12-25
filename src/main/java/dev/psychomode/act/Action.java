package dev.psychomode.act;

import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;

/** Something the character does over several ticks, behind one awaited call of a script. */
public abstract class Action implements Turns.Named {
	/** What an action uses. Two of one script run together only when they share nothing. */
	public static final int HANDS = 1;
	public static final int LEGS = 2;
	public static final int HEAD = 4;

	protected static final Minecraft MC = Minecraft.getInstance();

	final int uses;
	protected Run run;
	long call;
	/** Ticks since it started. */
	protected int age;
	protected Body body;
	/** What the script gets when it ends. */
	protected Object value = true;

	protected Action(int uses) {
		this.uses = uses;
	}

	/** One tick, before the game reads the keys. Returns whether it is finished; a ScriptError fails the call. */
	protected abstract boolean tick(LocalPlayer p);

	/** It was started, now that nothing is in its way. */
	protected void begun(LocalPlayer p) {}

	/** It ended, whatever way. */
	protected void ended() {}

	/** Makes another action part of this one. */
	protected final void adopt(Action child) {
		child.body = body;
		child.run = run;
	}

	/** One tick of a part; whether it is finished. */
	protected final boolean runChild(Action child, LocalPlayer p) {
		if (child.blockedByScreen()) return false;
		boolean done = child.tick(p);
		child.age++;
		if (done) body.camera.free(child);
		return done;
	}

	@Override
	public String called() {
		return getClass().getSimpleName().toLowerCase();
	}

	/** What it is doing, in a few words, for whoever asks. */
	@Override
	public String toString() {
		return getClass().getSimpleName().replaceAll("(?<=[a-z])(?=[A-Z])", " ").toLowerCase();
	}

	/** Waits while a screen the player opened is in the way of hands and head. */
	protected boolean blockedByScreen() {
		return false;
	}
}
