package dev.psychomode.api;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.act.Items;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.jvm.Convert;
import dev.psychomode.jvm.Handles;
import dev.psychomode.jvm.Members;
import dev.psychomode.script.Run;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Vec3i;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Executor;
import java.util.function.Predicate;
import java.util.stream.Stream;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;

/** {@code java}: the game's side of {@code native/src/java.js}. Only for scripts that ask for it, when the player allows it. */
public final class Internals {
	private Internals() {}

	private static final Map<Run, Handles> HANDLES = new HashMap<>();
	private static List<String> classes;

	private interface Body {
		Object run(Args a, Handles h) throws Throwable;
	}

	private static void java(String name, Body body) {
		now("__jvm." + name, a -> guarded(a, body));
	}

	private static Object guarded(Args a, Body body) {
		allow(a.run().name, a.run().internals);
		Run run = a.run();
		Handles h = HANDLES.computeIfAbsent(run, r -> new Handles((function, args) -> Minecraft.getInstance().schedule(() -> {
			Handles own = HANDLES.get(run);
			if (own != null && run.alive()) Engine.event(run.id(), "$java " + function, args.stream().map(own::give).toList());
		})));
		try {
			return body.run(a, h);
		} catch (Throwable t) {
			throw told(t);
		}
	}

	/** Refuses a script what it did not ask for, or the player does not allow. */
	public static void allow(String name, boolean asked) {
		if (!asked) throw new ScriptError("NotAllowed", "java is only for scripts that say so: put the line \"// @internals\" in the comment at the top");
		if (!Config.get().internals) {
			throw new ScriptError("NotAllowed", name + " uses the game's internals, which the player has not allowed. They can turn on Script Internals in the settings of Psychomode's panel; only they can");
		}
	}

	/** An exception of Java as a script sees it: by its name, and where it came from. */
	private static ScriptError told(Throwable t) {
		if (t instanceof ScriptError e) return e;
		Psychomode.LOG.debug("a script's call failed", t);
		String at = t.getStackTrace().length == 0 ? "" : " (at " + t.getStackTrace()[0] + ")";
		return new ScriptError(t.getClass().getSimpleName(), (t.getMessage() == null ? "failed" : t.getMessage()) + at);
	}

	static void register() {
		Convert.add(BlockPos.class, v -> Args.point(v) instanceof Vec3 p ? BlockPos.containing(p) : null);
		Convert.add(Vec3i.class, v -> Args.point(v) instanceof Vec3 p ? BlockPos.containing(p) : null);
		Convert.add(Vec3.class, Args::point);
		Convert.add(Identifier.class, v -> v instanceof String s ? Identifier.tryParse(s) : null);
		Convert.add(Component.class, v -> v instanceof String s ? Component.literal(s) : null);

		java("type", (a, h) -> h.type(load(a.text(0))));
		java("member", (a, h) -> Members.byId((int) a.num(0)).method(a.text(1)));
		java("has", (a, h) -> Members.byId((int) a.num(0)).has(a.text(1)));
		java("get", (a, h) -> {
			Object o = h.object(a.get(0));
			return h.give(Members.of(o).get(o, a.text(1)));
		});
		java("set", (a, h) -> {
			Object o = h.object(a.get(0));
			Members.of(o).set(o, a.text(1), h.take(a.get(2)));
			return null;
		});
		java("call", (a, h) -> {
			Object o = h.object(a.get(0));
			return h.give(Members.of(o).call(o, a.text(1), h.take((List<?>) a.get(2))));
		});
		java("index", (a, h) -> h.give(h.index(h.object(a.get(0)), (int) a.num(1))));
		java("setIndex", (a, h) -> {
			h.setIndex(h.object(a.get(0)), (int) a.num(1), h.take(a.get(2)));
			return null;
		});
		java("list", (a, h) -> h.list(h.object(a.get(0))));
		java("text", (a, h) -> String.valueOf(h.object(a.get(0))));
		java("is", (a, h) -> type(h, a.get(1)).isInstance(h.object(a.get(0))));
		java("array", (a, h) -> h.give(h.array(type(h, a.get(0)), h.take((List<?>) a.get(1)))));
		java("callback", (a, h) -> h.give(h.callback(type(h, a.get(0)), a.get(1), h.take(a.get(2)))));
		java("describe", (a, h) -> {
			Object o = a.get(0) instanceof String name ? new Members.Type(load(name)) : h.object(a.get(0));
			return Members.describe(o instanceof Members.Type t ? t.of() : o.getClass(), a.has(1) ? a.text(1) : null);
		});
		java("mark", (a, h) -> h.last());
		java("releaseAfter", (a, h) -> h.releaseAfter((int) a.num(0), numbers(a.get(1))));
		java("release", (a, h) -> {
			numbers(a.get(0)).forEach(h::release);
			return null;
		});

		later("__jvm.search", a -> guarded(a, (b, h) -> {
			Predicate<String> what = Items.pattern(b.text(0).contains("*") ? b.text(0) : "*" + b.text(0) + "*");
			int limit = (int) b.num(1, 40);
			return Api.work(b, () -> classes().stream().filter(c -> what.test(c) || what.test(c.toLowerCase())).sorted(Comparator.comparingInt((String c) -> c.length() - c.lastIndexOf('.'))).limit(limit).toList(), out -> out);
		}));
		later("__jvm.run", a -> guarded(a, (b, h) -> {
			Object o = h.object(b.get(1));
			String name = b.text(2);
			List<Object> args = h.take((List<?>) b.get(3));
			if (b.has(0) && !(h.object(b.get(0)) instanceof Executor)) throw new ScriptError("TypeError", "java.run: the first argument must be an Executor, such as the server of a single-player world, or null");
			return Api.work(b, b.has(0) ? (Executor) h.object(b.get(0)) : null, () -> {
				try {
					return Members.of(o).call(o, name, args);
				} catch (Throwable t) {
					throw told(t);
				}
			}, h::give);
		}));
		later("__jvm.wait", a -> guarded(a, (b, h) -> {
			if (!(h.object(b.get(0)) instanceof CompletionStage<?> future)) throw new ScriptError("TypeError", "java.wait: that is no future");
			var finish = Api.finish(b, h::give);
			future.whenComplete((value, t) -> finish.accept(t == null ? value : told(t instanceof CompletionException && t.getCause() != null ? t.getCause() : t)));
			return Engine.PENDING;
		}));
	}

	private static List<Integer> numbers(Object list) {
		return ((List<?>) list).stream().map(n -> ((Number) n).intValue()).toList();
	}

	/** A class by its name, or as a script holds it. */
	private static Class<?> type(Handles h, Object v) {
		if (v instanceof String name) return load(name);
		if (h.take(v) instanceof Convert.Held held) {
			if (held.object() instanceof Members.Type t) return t.of();
			if (held.object() instanceof Class<?> c) return c;
		}
		throw new ScriptError("TypeError", "expected a class: its full name, or what java.type gave");
	}

	private static Class<?> load(String name) {
		for (Class<?> c : new Class<?>[] {int.class, long.class, double.class, float.class, boolean.class, byte.class, short.class, char.class}) if (c.getName().equals(name)) return c;
		// A nested class may be written with a dot too.
		for (String n = name; ; ) {
			try {
				return Class.forName(n, true, Internals.class.getClassLoader());
			} catch (ClassNotFoundException e) {
				int dot = n.lastIndexOf('.');
				if (dot < 0) break;
				n = n.substring(0, dot) + "$" + n.substring(dot + 1);
			}
		}
		String simple = name.substring(name.lastIndexOf('.') + 1);
		throw new ScriptError("NoClass", "there is no class " + name + "; await java.search(\"" + simple + "\") finds full names");
	}

	/** The names of all classes of the game and its mods. */
	private static synchronized List<String> classes() {
		if (classes != null) return classes;
		TreeSet<String> out = new TreeSet<>();
		for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
			if (mod.getMetadata().getId().equals("java")) continue;
			for (Path root : mod.getRootPaths()) {
				try (Stream<Path> all = Files.walk(root)) {
					all.map(p -> root.relativize(p).toString().replace('\\', '/')).filter(p -> p.endsWith(".class") && !p.startsWith("META-INF/") && !p.matches(".*(\\$\\d.*|(package|module)-info\\.class)"))
						.forEach(p -> out.add(p.substring(0, p.length() - 6).replace('/', '.')));
				} catch (IOException | UncheckedIOException e) {
					Psychomode.LOG.warn("the classes of {} can't be listed", mod.getMetadata().getId(), e);
				}
			}
		}
		return classes = new ArrayList<>(out);
	}

	// ---------- the end of a run ----------

	/** The text of an object a run holds, for its log. */
	public static String text(Run run, long id) {
		Handles h = HANDLES.get(run);
		return h == null ? "a Java object" : String.valueOf(h.object((int) id));
	}

	/** A result with the text of Java's objects in their places, as they are gone after the run. */
	public static Object readable(Run run, Object v) {
		return switch (v) {
			case Map<?, ?> m when m.get("$java") instanceof Number id -> text(run, id.longValue());
			case Map<?, ?> m -> {
				Map<Object, Object> out = new java.util.LinkedHashMap<>();
				m.forEach((k, x) -> out.put(k, readable(run, x)));
				yield out;
			}
			case List<?> l -> l.stream().map(x -> readable(run, x)).collect(java.util.stream.Collectors.toCollection(ArrayList::new));
			case null, default -> v;
		};
	}

	static void forget(Run run) {
		Handles h = HANDLES.remove(run);
		if (h != null) h.close();
	}
}
