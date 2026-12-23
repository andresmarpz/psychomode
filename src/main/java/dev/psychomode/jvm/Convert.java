package dev.psychomode.jvm;

import dev.psychomode.engine.ScriptError;

import java.lang.reflect.Array;
import java.lang.reflect.Executable;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * A script's values as Java wants them. They come as null, {@link Boolean}, {@link Double}, {@link String}, {@link List}
 * and {@link Map}, with Java's own objects as {@link Held} and functions as {@link Callback}.
 */
public final class Convert {
	private Convert() {}

	/** An object of Java that a script passes back. */
	public record Held(Object object) {}

	/** A function of a script; {@code as} makes an object of an interface that calls it. */
	public interface Callback {
		Object as(Class<?> type);
	}

	private static final int NO = -1;
	private static final Map<Class<?>, Function<Object, Object>> MORE = new LinkedHashMap<>();

	/** Another way to make a class from a script's text or object; {@code make} answers null to what it can't use. */
	public static <T> void add(Class<T> type, Function<Object, T> make) {
		MORE.put(type, make::apply);
	}

	/** How far a value is from a type: 0 fits exactly, below 0 not at all. */
	static int cost(Class<?> type, Object v) {
		return switch (v) {
			case null -> type.isPrimitive() ? NO : 1;
			case Held h -> held(type, h.object);
			case Callback c -> type.isInterface() && !Collection.class.isAssignableFrom(type) ? 1 : NO;
			case Boolean b -> type == boolean.class || type == Boolean.class ? 0 : type == Object.class ? 5 : NO;
			case Double d -> number(type, d);
			case String s -> text(type, s);
			case List<?> l -> list(type, l);
			case Map<?, ?> m -> type == Map.class ? 1 : type == Object.class ? 5 : more(type, m);
			default -> type.isInstance(v) ? 0 : NO;
		};
	}

	private static int held(Class<?> type, Object object) {
		Object o = object instanceof Members.Type t && type != Object.class ? t.of() : object;
		if (type.isPrimitive()) return o instanceof Number || o instanceof Character || o instanceof Boolean ? widened(type, o) == null ? NO : 1 : NO;
		return !type.isInstance(o) ? NO : type == o.getClass() ? 0 : type == Object.class ? 2 : 1;
	}

	private static int number(Class<?> type, double d) {
		boolean whole = d == Math.rint(d) && !Double.isInfinite(d);
		if (type == int.class || type == Integer.class) return whole && (int) d == d ? 0 : NO;
		if (type == long.class || type == Long.class) return whole && Math.abs(d) < 0x1p63 ? 1 : NO;
		if (type == double.class || type == Double.class) return whole ? 2 : 0;
		if (type == float.class || type == Float.class) return whole ? 3 : 1;
		if (type == short.class || type == Short.class) return whole && (short) d == d ? 4 : NO;
		if (type == byte.class || type == Byte.class) return whole && (byte) d == d ? 5 : NO;
		return type == Number.class || type == Object.class || type == Comparable.class ? 6 : NO;
	}

	private static int text(Class<?> type, String s) {
		if (type == String.class) return 0;
		if (type == Object.class) return 5;
		if (type.isInstance(s)) return 1;
		if (type == char.class || type == Character.class) return s.length() == 1 ? 3 : NO;
		if (type.isEnum()) return constant(type, s) == null ? NO : 2;
		return more(type, s);
	}

	private static int list(Class<?> type, List<?> l) {
		if (type.isArray()) return l.stream().allMatch(v -> cost(type.getComponentType(), v) >= 0) ? 1 : NO;
		if (type == Object.class) return 5;
		return type.isInstance(l) ? 1 : type == Set.class ? 2 : NO;
	}

	private static int more(Class<?> type, Object v) {
		return MORE.containsKey(type) && MORE.get(type).apply(v) != null ? 3 : NO;
	}

	private static Object constant(Class<?> type, String name) {
		for (Object c : type.getEnumConstants()) if (((Enum<?>) c).name().equalsIgnoreCase(name)) return c;
		return null;
	}

	/** How far a call's arguments are from the parameters, all together. */
	static int cost(Executable e, List<?> args) {
		Class<?>[] types = e.getParameterTypes();
		int direct = types.length == args.size() ? sum(types, args, args.size()) : NO;
		if (direct >= 0 || !e.isVarArgs() || args.size() < types.length - 1) return direct;
		int first = sum(types, args, types.length - 1);
		if (first < 0) return NO;
		int rest = 10;
		Class<?> each = types[types.length - 1].getComponentType();
		for (Object v : args.subList(types.length - 1, args.size())) {
			int c = cost(each, v);
			if (c < 0) return NO;
			rest += c;
		}
		return first + rest;
	}

	private static int sum(Class<?>[] types, List<?> args, int n) {
		int all = 0;
		for (int i = 0; i < n; i++) {
			int c = cost(types[i], args.get(i));
			if (c < 0) return NO;
			all += c;
		}
		return all;
	}

	/** The arguments for a call whose cost is not below 0. */
	static Object[] arguments(Executable e, List<?> args) {
		Class<?>[] types = e.getParameterTypes();
		Object[] out = new Object[types.length];
		boolean spread = e.isVarArgs() && (types.length != args.size() || sum(types, args, types.length) < 0);
		int n = spread ? types.length - 1 : types.length;
		for (int i = 0; i < n; i++) out[i] = to(types[i], args.get(i));
		if (spread) out[n] = to(types[n], args.subList(n, args.size()));
		return out;
	}

	/** The value as a type it fits. */
	static Object to(Class<?> type, Object v) {
		return switch (v) {
			case null -> null;
			case Held h when type.isPrimitive() -> widened(type, h.object);
			case Held h -> h.object instanceof Members.Type t && type != Object.class ? t.of() : h.object;
			case Callback c -> c.as(type);
			case Double d -> of(type, d);
			case String s when type == char.class || type == Character.class -> s.charAt(0);
			case String s when type.isEnum() -> constant(type, s);
			case List<?> l when type.isArray() -> {
				Object array = Array.newInstance(type.getComponentType(), l.size());
				for (int i = 0; i < l.size(); i++) Array.set(array, i, to(type.getComponentType(), l.get(i)));
				yield array;
			}
			case List<?> l -> type == Set.class ? new LinkedHashSet<>(plain(l)) : plain(l);
			case Map<?, ?> m when !type.isInstance(m) -> MORE.get(type).apply(m);
			case Map<?, ?> m -> {
				Map<Object, Object> out = new LinkedHashMap<>();
				m.forEach((k, x) -> out.put(k, to(Object.class, x)));
				yield out;
			}
			default -> type.isInstance(v) || type.isPrimitive() ? v : MORE.get(type).apply(v);
		};
	}

	private static List<Object> plain(List<?> l) {
		List<Object> out = new ArrayList<>(l.size());
		for (Object v : l) out.add(to(Object.class, v));
		return out;
	}

	private static Object of(Class<?> type, double d) {
		if (type == double.class || type == Double.class) return d;
		if (type == int.class || type == Integer.class) return (int) d;
		if (type == long.class || type == Long.class) return (long) d;
		if (type == float.class || type == Float.class) return (float) d;
		if (type == short.class || type == Short.class) return (short) d;
		if (type == byte.class || type == Byte.class) return (byte) d;
		// To Java's own collections, 1 is an Integer.
		return (int) d == d ? (Object) (int) d : (Object) d;
	}

	/** A boxed value for a primitive parameter, or null when Java would not widen it. */
	private static Object widened(Class<?> type, Object o) {
		if (o instanceof Boolean) return type == boolean.class ? o : null;
		if (o instanceof Character) return type == char.class ? o : null;
		if (type == boolean.class || type == char.class) return null;
		Number n = (Number) o;
		if (type == long.class) return n instanceof Float || n instanceof Double ? null : n.longValue();
		int fits = number(type, n.doubleValue());
		return fits < 0 ? null : of(type, n.doubleValue());
	}

	/** What a function of an interface returns when the script says nothing about it. */
	static Object nothing(Class<?> type) {
		return !type.isPrimitive() || type == void.class ? null : Array.get(Array.newInstance(type, 1), 0);
	}

	static Object result(Class<?> type, Object v) {
		if (v == null) return nothing(type);
		if (cost(type, v) < 0) throw new ScriptError("TypeError", "java.callback: it must return " + type.getSimpleName() + ", not " + show(v));
		return to(type, v);
	}

	static String show(Object v) {
		return switch (v) {
			case null -> "null";
			case Held h -> h.object instanceof Members.Type t ? "the class " + t.of().getSimpleName() : h.object.getClass().getSimpleName();
			case Callback c -> "function";
			case String s -> "\"" + (s.length() > 40 ? s.substring(0, 40) + "…" : s) + "\"";
			case Double d when d == Math.rint(d) && Math.abs(d) < 1e15 -> String.valueOf(d.longValue());
			case List<?> l -> "a list";
			case Map<?, ?> m -> "an object with " + String.join(", ", m.keySet().stream().map(String::valueOf).toList());
			default -> v.toString();
		};
	}
}
