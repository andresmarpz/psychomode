package dev.psychomode.dev.mixin;

import com.mojang.blaze3d.platform.ClipboardManager;
import dev.psychomode.dev.Outside;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** A test game has a clipboard of its own; the real one belongs to whoever sits at the computer. */
@Mixin(ClipboardManager.class)
abstract class ClipboardMixin {
	@Inject(method = "setClipboard", at = @At("HEAD"), cancellable = true)
	private void keep(String text, CallbackInfo info) {
		Outside.keep("clipboard", text);
		info.cancel();
	}

	@Inject(method = "getClipboard", at = @At("HEAD"), cancellable = true)
	private void kept(CallbackInfoReturnable<String> info) {
		info.setReturnValue(Outside.kept("clipboard"));
	}
}
