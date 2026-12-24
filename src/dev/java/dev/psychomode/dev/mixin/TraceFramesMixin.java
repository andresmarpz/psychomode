package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** When each frame is done. */
@Mixin(Minecraft.class)
abstract class TraceFramesMixin {
	@Inject(method = "renderFrame", at = @At("RETURN"))
	private void drawn(boolean moves, CallbackInfo info) {
		Trace.mark("frame");
	}
}
