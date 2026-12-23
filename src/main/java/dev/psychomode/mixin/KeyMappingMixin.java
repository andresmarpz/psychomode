package dev.psychomode.mixin;

import dev.psychomode.act.VirtualKey;
import net.minecraft.client.KeyMapping;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** A second finger on every key: scripts press keys beside the player's own, and the game sees one press. */
@Mixin(KeyMapping.class)
abstract class KeyMappingMixin implements VirtualKey {
	@Shadow private boolean isDown;
	@Shadow private int clickCount;
	@Unique private boolean psychomode$held;

	@Inject(method = "isDown", at = @At("HEAD"), cancellable = true)
	private void psychomode$isDown(CallbackInfoReturnable<Boolean> cir) {
		if (psychomode$held) cir.setReturnValue(true);
	}

	@Override
	public void psychomode$hold(boolean down) {
		psychomode$held = down;
	}

	@Override
	public void psychomode$click() {
		clickCount++;
	}

	@Override
	public boolean psychomode$pressedByPlayer() {
		return isDown;
	}
}
