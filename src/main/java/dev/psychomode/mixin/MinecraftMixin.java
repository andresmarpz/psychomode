package dev.psychomode.mixin;

import dev.psychomode.Psychomode;
import dev.psychomode.Soon;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
abstract class MinecraftMixin {
	/** Mining goes on while the player looks at another window. */
	@Redirect(method = "handleKeybinds", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/MouseHandler;isMouseGrabbed()Z"))
	private boolean psychomode$grabbed(MouseHandler mouse) {
		return mouse.isMouseGrabbed() || Psychomode.body().active();
	}

	/** Not required, as {@link FramerateLimiterMixin}. */
	@Inject(method = "runTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/Minecraft;renderFrame(Z)V"), require = 0)
	private void psychomode$loopDraws(CallbackInfo ci) {
		Soon.loop(true);
	}

	@Inject(method = "runTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/Minecraft;renderFrame(Z)V", shift = At.Shift.AFTER), require = 0)
	private void psychomode$loopHasDrawn(CallbackInfo ci) {
		Soon.loop(false);
	}

	@Inject(method = "renderFrame", at = @At("HEAD"), require = 0)
	private void psychomode$draws(CallbackInfo ci) {
		Soon.frame(true);
	}

	@Inject(method = "renderFrame", at = @At("RETURN"), require = 0)
	private void psychomode$hasDrawn(CallbackInfo ci) {
		Soon.frame(false);
	}

	/** So does everything else: no pause menu for losing the focus while a script works. */
	@Inject(method = "pauseIfInactive", at = @At("HEAD"), cancellable = true)
	private void psychomode$keepGoing(CallbackInfo ci) {
		if (Psychomode.scripts() != null && Psychomode.scripts().working()) ci.cancel();
	}
}
