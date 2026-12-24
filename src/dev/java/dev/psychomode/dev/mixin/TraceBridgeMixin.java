package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import dev.psychomode.agent.Bridge;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A request came in, and its answer went out. */
@Mixin(value = Bridge.class, remap = false)
abstract class TraceBridgeMixin {
	@Inject(method = "handle", at = @At("HEAD"))
	private static void handleHead(CallbackInfo info) {
		Trace.mark("request");
	}

	@Inject(method = "handle", at = @At("RETURN"))
	private static void handleReturn(CallbackInfo info) {
		Trace.mark("answered");
	}
}
