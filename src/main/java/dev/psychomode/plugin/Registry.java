package dev.psychomode.plugin;

import java.util.concurrent.CompletionStage;
import java.util.function.Supplier;

/**
 * Where a mod adds functions and events for scripts. All are under the mod's id: {@code now("ore", ...)} of the mod
 * {@code my-mod} is {@code myMod.ore(...)} in a script.
 *
 * <p>Functions give null, booleans, numbers, text, lists, maps with text as keys, or a BlockPos or Vec3, which scripts
 * get as {@code { x, y, z }}; anything else becomes its text. They fail with a
 * {@link dev.psychomode.engine.ScriptError}, whose name and message the script sees.
 */
public interface Registry {
	interface Now {
		Object run(Call call) throws Exception;
	}

	interface Later {
		CompletionStage<?> run(Call call) throws Exception;
	}

	/** A function that answers at once. It runs on the client thread, where it holds up the game. */
	void now(String name, Now function);

	/**
	 * A function that scripts await. It starts on the client thread and may finish on any. When the script ends before
	 * it, a {@link java.util.concurrent.CompletableFuture} is cancelled.
	 */
	void later(String name, Later function);

	/**
	 * Sends an event to all scripts that listen, from any thread: {@code emit("found", ...)} is for
	 * {@code on('myMod.found', fn)}. The value is only asked for, on the client thread, when some script does. Keep the
	 * registry to send events later.
	 */
	void emit(String event, Supplier<?> value);
}
