package dev.psychomode.api;

import dev.psychomode.Psychomode;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.plugin.Registry;
import dev.psychomode.plugin.ScriptPlugin;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.Minecraft;
import net.minecraft.core.Vec3i;
import net.minecraft.world.phys.Vec3;

import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/** What other mods add for scripts. */
public final class Plugins {
	private Plugins() {}

	private static final StringBuilder TYPES = new StringBuilder();

	/** Asks all mods, before the engine wants to know the functions. One that fails adds nothing. */
	public static void load() {
		for (var entry : FabricLoader.getInstance().getEntrypointContainers("psychomode", ScriptPlugin.class)) {
			ModContainer mod = entry.getProvider();
			String id = mod.getMetadata().getId();
			try {
				Adding adding = new Adding(namespace(id));
				entry.getEntrypoint().register(adding);
				TYPES.append(add(adding, id, mod.getMetadata().getName(), mod.findPath("psychomode.d.ts").map(Plugins::read).orElse("")));
			} catch (Exception | LinkageError e) {
				Psychomode.LOG.error("what {} has for scripts can't be used", id, e);
			}
		}
	}

	/** The documentation of what the mods add. */
	public static String types() {
		return TYPES.toString();
	}

	private static String read(java.nio.file.Path file) {
		try {
			return Files.readString(file).replace("\r\n", "\n").strip();
		} catch (IOException e) {
			throw new java.io.UncheckedIOException(e);
		}
	}

	/** {@code my-mod} is {@code myMod}. */
	static String namespace(String id) {
		return Pattern.compile("-+(\\w?)").matcher(id).replaceAll(m -> m.group(1).toUpperCase());
	}

	private static String add(Adding adding, String id, String name, String types) {
		String head = adding.namespace + ".";
		if (Api.paths().stream().anyMatch(p -> p.startsWith(head)) || adding.namespace.equals("java")) throw new IllegalStateException("scripts have a " + adding.namespace + " already");
		for (Api.Function f : adding.functions) {
			Api.add(f);
			if (!Pattern.compile("\\b" + f.path().substring(head.length()) + "\\b").matcher(types).find()) Psychomode.LOG.warn("{} does not say in its psychomode.d.ts what {} does", id, f.path());
		}
		return types.isEmpty() ? "" : "\n// ---------- from the mod " + name + " ----------\n\n" + types + "\n";
	}

	private static final class Adding implements Registry {
		final String namespace;
		final List<Api.Function> functions = new ArrayList<>();

		Adding(String namespace) {
			this.namespace = namespace;
		}

		private void add(String name, boolean async, Api.Body body) {
			if (!name.matches("[A-Za-z]\\w*")) throw new IllegalArgumentException("a function can't be called " + name);
			functions.add(new Api.Function(namespace + "." + name, async, body));
		}

		@Override
		public void now(String name, Now function) {
			add(name, false, a -> {
				try {
					return plain(function.run(a));
				} catch (Exception e) {
					throw told(a, e);
				}
			});
		}

		@Override
		public void later(String name, Later function) {
			add(name, true, a -> {
				CompletionStage<?> answer;
				try {
					answer = function.run(a);
				} catch (Exception e) {
					throw told(a, e);
				}
				if (answer == null) return null;
				var finish = Api.finish(a, Plugins::plain, () -> {
					if (answer instanceof CompletableFuture<?> f) f.cancel(false);
				});
				answer.whenComplete((value, e) -> finish.accept(e == null ? value : e instanceof CompletionException && e.getCause() != null ? e.getCause() : e));
				return Engine.PENDING;
			});
		}

		@Override
		public void emit(String event, Supplier<?> value) {
			Minecraft.getInstance().execute(() -> Events.emit(namespace + "." + event, () -> plain(value.get())));
		}
	}

	private static RuntimeException told(Args a, Exception e) {
		if (e instanceof ScriptError s) return s;
		Psychomode.LOG.error("{} failed", a.function(), e);
		return new ScriptError(e.getClass().getSimpleName(), a.function() + " failed: " + e.getMessage());
	}

	/** A value of a mod as the engine takes it. */
	private static Object plain(Object v) {
		return switch (v) {
			case Vec3i p -> Args.map("x", p.getX(), "y", p.getY(), "z", p.getZ());
			case Vec3 p -> Args.map("x", p.x, "y", p.y, "z", p.z);
			case Map<?, ?> m -> {
				Map<Object, Object> out = LinkedHashMap.newLinkedHashMap(m.size());
				m.forEach((k, x) -> out.put(k, plain(x)));
				yield out;
			}
			case java.util.Collection<?> l -> {
				List<Object> out = new ArrayList<>();
				for (Object x : l) out.add(plain(x));
				yield out;
			}
			case null, default -> v;
		};
	}
}
