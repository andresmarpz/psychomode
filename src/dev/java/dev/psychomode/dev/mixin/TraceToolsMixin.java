package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import com.google.gson.JsonObject;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The work of a tool, and when it knows that a script has ended. */
@Mixin(targets = "dev.psychomode.agent.Tools", remap = false)
abstract class TraceToolsMixin {
	@Inject(method = "call", at = @At("HEAD"))
	private static void callHead(CallbackInfoReturnable<JsonObject> info) {
		Trace.mark("call");
	}

	@Inject(method = "call", at = @At("RETURN"))
	private static void callReturn(CallbackInfoReturnable<JsonObject> info) {
		Trace.mark("called");
	}

	@Inject(method = "report", at = @At("HEAD"))
	private static void reportHead(CallbackInfoReturnable<JsonObject> info) {
		Trace.mark("report");
	}
}
