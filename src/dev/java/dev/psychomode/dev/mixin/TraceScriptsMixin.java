package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import dev.psychomode.script.Scripts;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A script has ended. */
@Mixin(value = Scripts.class, remap = false)
abstract class TraceScriptsMixin {
	@Inject(method = "exit", at = @At("HEAD"))
	private void exitHead(CallbackInfo info) {
		Trace.mark("exit");
	}
}
