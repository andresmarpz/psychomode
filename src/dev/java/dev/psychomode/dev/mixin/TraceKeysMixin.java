package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import dev.psychomode.act.Keys;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The jump key goes down for the game. */
@Mixin(value = Keys.class, remap = false)
abstract class TraceKeysMixin {
	@Shadow
	private boolean[] held;
	@Unique
	private boolean down;

	@Inject(method = "apply", at = @At("RETURN"))
	private void applyReturn(CallbackInfo info) {
		if (held[4] && !down) Trace.mark("key");
		down = held[4];
	}
}