package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Cost;
import dev.psychomode.Psychomode;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Times what the game calls each tick and frame, for {@link Cost}. */
@Mixin(value = Psychomode.class, remap = false)
abstract class CostMixin {
	@Inject(method = "beforeTick", at = @At("HEAD"))
	private static void beforeTickBegins(CallbackInfo ci) {
		Cost.begin(Cost.Part.BEFORE_TICK);
	}

	@Inject(method = "beforeTick", at = @At("RETURN"))
	private static void beforeTickEnds(CallbackInfo ci) {
		Cost.end(Cost.Part.BEFORE_TICK);
	}

	@Inject(method = "afterTick", at = @At("HEAD"))
	private static void afterTickBegins(CallbackInfo ci) {
		Cost.begin(Cost.Part.AFTER_TICK);
	}

	@Inject(method = "afterTick", at = @At("RETURN"))
	private static void afterTickEnds(CallbackInfo ci) {
		Cost.end(Cost.Part.AFTER_TICK);
	}

	@Inject(method = "frame", at = @At("HEAD"))
	private static void frameBegins(CallbackInfo ci) {
		Cost.begin(Cost.Part.FRAME);
	}

	@Inject(method = "frame", at = @At("RETURN"))
	private static void frameEnds(CallbackInfo ci) {
		Cost.end(Cost.Part.FRAME);
	}
}
