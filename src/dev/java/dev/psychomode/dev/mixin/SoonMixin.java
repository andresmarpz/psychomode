package dev.psychomode.dev.mixin;

import dev.psychomode.Soon;
import dev.psychomode.dev.Trace;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Notes from where work between frames is done, and can leave it out. */
@Mixin(value = Soon.class, remap = false)
abstract class SoonMixin {
	@Inject(method = "between", at = @At("HEAD"), cancellable = true)
	private static void leaveOut(CallbackInfo info) {
		if (!Trace.between) info.cancel();
	}

	@Inject(method = "between", at = @At(value = "INVOKE", target = "Ldev/psychomode/Soon;work()V"))
	private static void visit(CallbackInfo info) {
		Trace.visit();
	}
}
