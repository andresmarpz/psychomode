package dev.psychomode.dev.mixin;

import com.mojang.blaze3d.platform.Window;
import org.lwjgl.sdl.SDLVideo;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** A test game stays out of sight, so that it never takes the focus; {@code -Dpsychomode.show=true} shows it. */
@Mixin(Window.class)
abstract class WindowMixin {
	@Redirect(method = "*", at = @At(value = "INVOKE", target = "Lorg/lwjgl/sdl/SDLVideo;SDL_ShowWindow(J)Z", remap = false))
	private boolean stayHidden(long window) {
		return !Boolean.getBoolean("psychomode.show") || SDLVideo.SDL_ShowWindow(window);
	}
}