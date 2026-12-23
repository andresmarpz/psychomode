package dev.psychomode.plugin;

import dev.psychomode.engine.ScriptError;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.Vec3;

/**
 * One call of a mod's function by a script. The arguments are numbered from 0; the methods for a kind of value fail with
 * an error for the script when it gave something else, or nothing.
 */
public interface Call {
	/** An argument as it is: null, {@link Boolean}, {@link Double}, {@link String}, {@link java.util.List} or {@link java.util.Map}. */
	Object get(int i);

	/** Whether there is an argument that is not null or undefined. */
	boolean has(int i);

	double num(int i);

	double num(int i, double otherwise);

	String text(int i);

	Vec3 point(int i);

	BlockPos block(int i);

	/** The error for an argument that is not what it should be: {@code throw call.bad(0, "a color")}. */
	ScriptError bad(int i, String expected);
}
