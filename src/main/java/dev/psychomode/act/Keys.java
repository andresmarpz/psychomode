package dev.psychomode.act;

import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.player.Player;

/** The keys scripts hold. Each tick starts with none: whoever wants one held presses it again. */
public final class Keys {
	private final Options options = Minecraft.getInstance().options;
	private final KeyMapping[] all = {
		options.keyUp, options.keyDown, options.keyLeft, options.keyRight, options.keyJump, options.keyShift,
		options.keySprint, options.keyAttack, options.keyUse,
	};
	private final boolean[] want = new boolean[all.length];
	private final boolean[] held = new boolean[all.length];

	public void clear() {
		java.util.Arrays.fill(want, false);
	}

	private void press(int i) {
		want[i] = true;
	}

	public void jump() { press(4); }
	public void sneak() { press(5); }
	public void sprint() { press(6); }
	public void holdAttack() { press(7); }
	public void holdUse() { press(8); }

	public boolean walks() {
		return want[0] || want[1] || want[2] || want[3] || want[4];
	}

	public boolean sneaks() {
		return want[5];
	}

	public void clickAttack() { VirtualKey.of(options.keyAttack).psychomode$click(); }
	public void clickUse() { VirtualKey.of(options.keyUse).psychomode$click(); }

	/** Presses by name, for scripts that steer by themselves. */
	public void press(String name) {
		switch (name) {
			case "forward" -> press(0);
			case "back" -> press(1);
			case "left" -> press(2);
			case "right" -> press(3);
			case "jump" -> jump();
			case "sneak" -> sneak();
			case "sprint" -> sprint();
			case "attack" -> holdAttack();
			case "use" -> holdUse();
			default -> throw new IllegalArgumentException("no key " + name + "; there are forward, back, left, right, jump, sneak, sprint, attack and use");
		}
	}

	/** Presses the movement keys that go closest to a direction, whichever way the player looks. */
	public void walk(Player player, double dx, double dz) {
		double wanted = Math.toDegrees(Math.atan2(dz, dx)) - 90;
		int eighth = Math.floorMod(Math.round(Mth.wrapDegrees((float) (wanted - player.getYRot())) / 45f), 8);
		if (eighth == 7 || eighth <= 1) press(0);
		if (eighth >= 3 && eighth <= 5) press(1);
		if (eighth >= 1 && eighth <= 3) press(3);
		if (eighth >= 5) press(2);
	}

	/** Hands the wanted keys to the game. */
	public void apply() {
		for (int i = 0; i < all.length; i++) {
			if (held[i] != want[i]) VirtualKey.of(all[i]).psychomode$hold(held[i] = want[i]);
		}
	}

	public void release() {
		clear();
		apply();
	}

	/** Whether the player presses the use button themselves. */
	public boolean playerUses() {
		return VirtualKey.of(options.keyUse).psychomode$pressedByPlayer();
	}

	/** Whether the player presses a movement key: they want the controls. */
	public boolean playerMoves() {
		for (int i = 0; i < 6; i++) if (VirtualKey.of(all[i]).psychomode$pressedByPlayer()) return true;
		return false;
	}
}
