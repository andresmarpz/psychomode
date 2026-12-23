package dev.psychomode.dev.mixin;

import com.mojang.blaze3d.platform.InputConstants;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A test game never moves or captures the real mouse: the game would do so even from the background. */
@Mixin(InputConstants.class)
abstract class MouseMixin {
	@Inject(method = {"grabMouse", "releaseMouse"}, at = @At("HEAD"), cancellable = true)
	private static void leaveTheMouse(CallbackInfo info) {
		info.cancel();
	}
}