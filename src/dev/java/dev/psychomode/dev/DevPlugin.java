package dev.psychomode.dev;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.plugin.Registry;
import dev.psychomode.plugin.ScriptPlugin;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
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
		registry.now("console", c -> {
			host("command", c.text(0));
			return null;
		});
		registry.now("hold", c -> {
			host("hold", c.num(0));
			return null;
		});
		registry.later("joins", c -> Second.join(c.text(0)));
		registry.now("leaves", c -> {
			Second.leave();
			return null;
		});
		registry.now("other", c -> Second.get().state());
		registry.later("goes", c -> Second.get().go(Vec3.atBottomCenterOf(c.block(0))));
		registry.now("uses", c -> {
			Second.get().use(c.block(0));
			return null;
		});
		registry.now("clicks", c -> {
			Second.get().click((int) c.num(0));
			return null;
		});
		registry.now("closes", c -> {
			Second.get().close();
			return null;
		});
		registry.later("breaks", c -> Second.get().breaks(c.block(0), (int) c.num(1)));
		registry.now("hits", c -> {
			Second.get().hit();
			return null;
		});
		registry.now("fail", c -> {
			throw c.has(0) ? new ScriptError("NoLuck", c.text(0)) : new IllegalStateException("broken");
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
		registry.now("cancelled", c -> waiting != null && waiting.isCancelled());
	}
}
