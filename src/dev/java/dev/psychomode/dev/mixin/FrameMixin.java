package dev.psychomode.dev.mixin;

import dev.psychomode.Psychomode;
import dev.psychomode.dev.Pace;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** The head turns as far in a tick as it does at the usual speed. */
@Mixin(value = Psychomode.class, remap = false)
abstract class FrameMixin {
	@ModifyVariable(method = "frame", at = @At("STORE"), ordinal = 0)
	private static double inGameTime(double seconds) {
		return seconds * Pace.speed();
	}
}
