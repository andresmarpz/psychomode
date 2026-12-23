package dev.psychomode.act;

import net.minecraft.client.KeyMapping;

/** What {@code KeyMappingMixin} adds to every key. */
public interface VirtualKey {
	void psychomode$hold(boolean down);

	void psychomode$click();

	boolean psychomode$pressedByPlayer();

	static VirtualKey of(KeyMapping key) {
		return (VirtualKey) key;
	}
}
