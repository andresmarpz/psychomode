package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Cost;
import dev.psychomode.ui.Overlay;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Times the overlay, for {@link Cost}. */
@Mixin(value = Overlay.class, remap = false)
abstract class CostOverlayMixin {
	@Inject(method = "draw", at = @At("HEAD"))
	private static void drawBegins(CallbackInfo ci) {
		Cost.begin(Cost.Part.OVERLAY);
	}

	@Inject(method = "draw", at = @At("RETURN"))
	private static void drawEnds(CallbackInfo ci) {
		Cost.end(Cost.Part.OVERLAY);
	}
}
