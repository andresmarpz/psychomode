package dev.psychomode.dev.mixin;

import dev.psychomode.Psychomode;
import dev.psychomode.dev.Motion;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Where the head is after each frame, for {@link Motion}. */
@Mixin(value = Psychomode.class, remap = false)
abstract class MotionMixin {
	@Inject(method = "frame", at = @At("HEAD"))
	private static void frameBegins(CallbackInfo ci) {
		Motion.begin();
	}

	@Inject(method = "frame", at = @At("RETURN"))
	private static void frameEnds(CallbackInfo ci) {
		Motion.end();
	}

	@Inject(method = "beforeTick", at = @At("HEAD"))
	private static void ticks(CallbackInfo ci) {
		Motion.tick();
	}
}
