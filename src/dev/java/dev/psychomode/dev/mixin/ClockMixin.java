package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Pace;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Lets a test game run faster than 20 ticks a second, the player too, and draw only now and then. */
@Mixin(Minecraft.class)
abstract class ClockMixin {
	@Shadow
	public ClientLevel level;

	/** The game itself lets /tick rate only slow the player down. */
	@Inject(method = "getTickTargetMillis", at = @At("HEAD"), cancellable = true)
	private void asFastAsTheServer(float usual, CallbackInfoReturnable<Float> info) {
		if (level != null && level.tickRateManager().runsNormally()) info.setReturnValue(level.tickRateManager().millisecondsPerTick());
	}

	@ModifyVariable(method = "runTick", at = @At("STORE"), ordinal = 0)
	private int withTheServer(int ticks) {
		return Pace.ticks((Minecraft) (Object) this, ticks);
	}

	@Inject(method = "renderFrame", at = @At("HEAD"), cancellable = true)
	private void drawSeldom(boolean advance, CallbackInfo info) {
		if (advance && Pace.skips((Minecraft) (Object) this)) info.cancel();
	}
}
