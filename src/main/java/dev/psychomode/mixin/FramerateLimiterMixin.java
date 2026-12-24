package dev.psychomode.mixin;

import dev.psychomode.Soon;
import net.minecraft.client.FramerateLimiter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(FramerateLimiter.class)
abstract class FramerateLimiterMixin {
	/**
	 * Something woke the game from its wait for the next frame, or that is over; it looks at the time again after this.
	 * Not required: with a limiter of another mod agents wait for the next frame, and nothing else changes.
	 */
	@Inject(method = "limitDisplayFPS", at = @At(value = "INVOKE", target = "Ljava/util/concurrent/locks/LockSupport;parkNanos(J)V", shift = At.Shift.AFTER), require = 0)
	private static void psychomode$between(CallbackInfo ci) {
		Soon.between();
	}
}
