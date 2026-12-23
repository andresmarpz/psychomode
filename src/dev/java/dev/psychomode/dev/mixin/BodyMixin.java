package dev.psychomode.dev.mixin;

import dev.psychomode.act.Body;
import dev.psychomode.dev.DevPlugin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Lets it fail before it does anything, for dev/broken.mjs. */
@Mixin(value = Body.class, remap = false)
abstract class BodyMixin {
	@Inject(method = "tick", at = @At("HEAD"))
	private void breaks(CallbackInfo ci) {
		if (DevPlugin.broken <= 0) return;
		DevPlugin.broken--;
		throw new IllegalStateException("broken for a test");
	}
}