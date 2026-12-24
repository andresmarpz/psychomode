package dev.psychomode.dev.mixin;

import com.mojang.blaze3d.platform.FramerateLimitTracker;
import dev.psychomode.dev.Trace;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** As few frames as the game draws when it is minimised or nobody touches it; it waits for the next one as it does then. */
@Mixin(FramerateLimitTracker.class)
abstract class LimitMixin {
	@Inject(method = "getFramerateLimit", at = @At("RETURN"), cancellable = true)
	private void few(CallbackInfoReturnable<Integer> info) {
		if (Trace.frames > 0) info.setReturnValue(Trace.frames);
	}
}
