package dev.psychomode.dev.mixin;

import com.mojang.blaze3d.Blaze3D;
import dev.psychomode.dev.Outside;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.net.URI;

/** A test game opens no folder, file or page on the screen of whoever sits at the computer. */
@Mixin(Blaze3D.class)
abstract class OpenMixin {
	@Inject(method = "openUri", at = @At("HEAD"), cancellable = true)
	private static void keep(URI uri, CallbackInfo info) {
		Outside.keep("opened", uri.toString());
		info.cancel();
	}
}
