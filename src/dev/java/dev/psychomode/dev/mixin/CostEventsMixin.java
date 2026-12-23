package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Cost;
import dev.psychomode.api.Events;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Times what each changed block costs, for {@link Cost}. */
@Mixin(value = Events.class, remap = false)
abstract class CostEventsMixin {
	@Inject(method = "block", at = @At("HEAD"))
	private static void blockBegins(CallbackInfo ci) {
		Cost.begin(Cost.Part.BLOCK);
	}

	@Inject(method = "block", at = @At("RETURN"))
	private static void blockEnds(CallbackInfo ci) {
		Cost.end(Cost.Part.BLOCK);
	}
}
