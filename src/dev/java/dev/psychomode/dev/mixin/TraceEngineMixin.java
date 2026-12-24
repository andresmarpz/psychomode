package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import dev.psychomode.engine.Engine;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The type check, the start of a script and its first turn. */
@Mixin(value = Engine.class, remap = false)
abstract class TraceEngineMixin {
	@Inject(method = "check", at = @At("HEAD"))
	private static void checkHead(CallbackInfoReturnable<String> info) {
		Trace.mark("check");
		Trace.work(false);
	}

	@Inject(method = "check", at = @At("RETURN"))
	private static void checkReturn(CallbackInfoReturnable<String> info) {
		Trace.work(true);
		Trace.mark("checked");
	}

	@Inject(method = "start", at = @At("HEAD"))
	private static void startHead(CallbackInfoReturnable<Long> info) {
		Trace.mark("start");
	}

	@Inject(method = "start", at = @At("RETURN"))
	private static void startReturn(CallbackInfoReturnable<Long> info) {
		Trace.started();
	}

	@Inject(method = "pump", at = @At("HEAD"))
	private static void pumpHead(CallbackInfoReturnable<Integer> info) {
		Trace.pumps();
	}
}
