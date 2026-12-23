package dev.psychomode.mixin;

import com.mojang.blaze3d.platform.InputConstants;
import dev.psychomode.api.Events;
import net.minecraft.client.KeyboardHandler;
import net.minecraft.client.Minecraft;
import net.minecraft.client.input.KeyEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(KeyboardHandler.class)
abstract class KeyboardHandlerMixin {
	/** Scripts hear of keys in the game, never of what is typed in a screen. */
	@Inject(method = "keyPress", at = @At("HEAD"))
	private void psychomode$key(long window, int action, KeyEvent event, CallbackInfo ci) {
		if (action == 1 && Minecraft.getInstance().gui.screen() == null) Events.key(InputConstants.getKey(event));
	}
}
