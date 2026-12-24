package dev.psychomode.dev;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.InputConstants;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.plugin.Registry;
import dev.psychomode.plugin.ScriptPlugin;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** A mod that adds to Psychomode, to test that it can. */
public final class DevPlugin implements ScriptPlugin {
	private CompletableFuture<Object> waiting;
	/** In how many ticks from now moving the character fails. */
	public static int broken;

	/** Tells something to dev/server.mjs, which runs the server. */
	private static void host(String what, Object value) {
		try {
			var state = JsonParser.parseString(Files.readString(Minecraft.getInstance().gameDirectory.toPath().resolve("server/state.json"))).getAsJsonObject();
			var line = new JsonObject();
			line.add("token", state.get("token"));
			if (value instanceof Number n) line.addProperty(what, n);
			else line.addProperty(what, value.toString());
			try (Socket socket = new Socket("127.0.0.1", state.get("control").getAsInt())) {
				socket.setSoTimeout(5000);
				socket.getOutputStream().write((line + "\n").getBytes(StandardCharsets.UTF_8));
				if (socket.getInputStream().read() != 'o') throw new ScriptError("the server's console does not answer");
			}
		} catch (IOException e) {
			throw new ScriptError("there is no server: " + e.getMessage());
		}
	}

	@Override
	public void register(Registry registry) {
		registry.now("above", c -> Map.of("at", c.block(0).above((int) c.num(1, 1)), "all", List.of(BlockPos.ZERO)));
		// Sets up tests, so the limit for what scripts send does not count here.
		registry.now("command", c -> {
			Minecraft.getInstance().player.connection.sendCommand(c.text(0));
			return null;
		});
		// The player's own finger on the use button, a click of their own on a block, and their own closing of a menu.
		registry.now("use", c -> {
			var mc = Minecraft.getInstance();
			var key = InputConstants.getKey(mc.options.keyUse.saveString());
			boolean down = Boolean.TRUE.equals(c.get(0));
			if (down) KeyMapping.click(key);
			KeyMapping.set(key, down);
			return null;
		});
		registry.now("useOn", c -> {
			var mc = Minecraft.getInstance();
			var at = c.block(0);
			var hit = new BlockHitResult(new Vec3(at.getX() + 0.5, at.getY() + 1, at.getZ() + 0.5), Direction.UP, at, false);
			mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
			return null;
		});
		registry.now("closeMenu", c -> {
			Minecraft.getInstance().player.closeContainer();
			return null;
		});
		registry.now("console", c -> {
			host("command", c.text(0));
			return null;
		});
		registry.now("hold", c -> {
			host("hold", c.num(0));
			return null;
		});
		registry.now("fail", c -> {
			throw c.has(0) ? new ScriptError("NoLuck", c.text(0)) : new IllegalStateException("broken");
		});
		registry.now("breakBody", c -> {
			broken = (int) c.num(0);
			return null;
		});
		registry.later("slow", c -> CompletableFuture.supplyAsync(() -> {
			registry.emit("slept", () -> Map.of("ms", c.num(0)));
			return c.num(0);
		}, CompletableFuture.delayedExecutor((long) c.num(0), TimeUnit.MILLISECONDS)));
		registry.later("never", c -> waiting = new CompletableFuture<>());
		registry.now("cost", c -> {
			if (c.has(0)) Cost.measure(c.text(0), (int) c.num(1));
			return Cost.done();
		});
		registry.now("motion", c -> {
			if (Boolean.TRUE.equals(c.get(0))) {
				Motion.start(c.has(1) ? Minecraft.getInstance().gameDirectory.toPath().resolve("motion/" + c.text(1).replaceAll("[^\\w-]", "_")) : null);
				return null;
			}
			String rows = Motion.stop();
			if (c.has(1)) {
				try {
					var file = Minecraft.getInstance().gameDirectory.toPath().resolve("motion/" + c.text(1).replaceAll("[^\\w-]", "_") + ".csv");
					Files.createDirectories(file.getParent());
					Files.writeString(file, rows);
				} catch (IOException e) {
					throw new ScriptError("the record could not be kept: " + e.getMessage());
				}
			}
			return rows;
		});
		registry.now("now", c -> System.nanoTime() / 1e6);
		registry.now("between", c -> Trace.between = Boolean.TRUE.equals(c.get(0)));
		registry.now("visits", c -> Trace.visits());
		registry.now("frames", c -> {
			Trace.frames = ((Number) c.get(0)).intValue();
			return null;
		});
		registry.now("mark", c -> {
			Trace.mark(c.text(0));
			return null;
		});
		registry.now("trace", c -> {
			if (Boolean.TRUE.equals(c.get(0))) Trace.start();
			else try {
				Trace.stop(Minecraft.getInstance().gameDirectory.toPath().resolve("trace.txt"));
			} catch (IOException e) {
				throw new ScriptError("the marks could not be written: " + e.getMessage());
			}
			return null;
		});
		registry.now("cancelled", c -> waiting != null && waiting.isCancelled());
	}
}
