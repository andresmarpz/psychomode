package dev.psychomode.mixin;

import dev.psychomode.Psychomode;
import net.minecraft.client.MouseHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
abstract class MouseHandlerMixin {
	/** Where the game turns the player by the mouse, once a frame, is where scripts turn the player too. */
	@Inject(method = "handleAccumulatedMovement", at = @At("HEAD"))
	private void psychomode$frame(CallbackInfo ci) {
		Psychomode.frame();
	}
}
