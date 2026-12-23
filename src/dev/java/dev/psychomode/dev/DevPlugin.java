package dev.psychomode.dev;

import dev.psychomode.engine.ScriptError;
import dev.psychomode.plugin.Registry;
import dev.psychomode.plugin.ScriptPlugin;
import net.minecraft.core.BlockPos;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** A mod that adds to Psychomode, to test that it can. */
public final class DevPlugin implements ScriptPlugin {
	private CompletableFuture<Object> waiting;

	@Override
	public void register(Registry registry) {
		registry.now("above", c -> Map.of("at", c.block(0).above((int) c.num(1, 1)), "all", List.of(BlockPos.ZERO)));
		registry.now("fail", c -> {
			throw c.has(0) ? new ScriptError("NoLuck", c.text(0)) : new IllegalStateException("broken");
		});
		registry.later("slow", c -> CompletableFuture.supplyAsync(() -> {
			registry.emit("slept", () -> Map.of("ms", c.num(0)));
			return c.num(0);
		}, CompletableFuture.delayedExecutor((long) c.num(0), TimeUnit.MILLISECONDS)));
		registry.later("never", c -> waiting = new CompletableFuture<>());
		registry.now("cancelled", c -> waiting != null && waiting.isCancelled());
	}
}
