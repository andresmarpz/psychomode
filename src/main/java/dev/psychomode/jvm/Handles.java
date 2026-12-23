package dev.psychomode.jvm;

import dev.psychomode.engine.ScriptError;
import it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The objects of Java one run holds, by number. An object keeps its number, so asking for it again costs nothing. All
 * are let go when the run ends. For the client thread only, but for {@link Calls}.
 */
public final class Handles {
	/** Takes a call from Java to a function of the script, on whatever thread it happens. */
	public interface Calls {
		void call(int function, List<?> args);
	}

	/** More than any script needs at once; one that gets there forgets to let go. */
	private static final int MOST = 250_000;
	private static final int LONGEST_LIST = 1_000_000;

	private final Calls calls;
	private final Int2ObjectOpenHashMap<Object> objects = new Int2ObjectOpenHashMap<>();
	private final Map<Object, Integer> numbers = new IdentityHashMap<>();
	private final Int2ObjectOpenHashMap<ParameterizedType> generics = new Int2ObjectOpenHashMap<>();
	private final Map<Class<?>, Members.Type> types = new HashMap<>();
	private final Map<List<Object>, Object> proxies = new HashMap<>();
	private int last;
	private volatile boolean closed;

	public Handles(Calls calls) {
		this.calls = calls;
	}

	/** The run ended. Listeners Java still has do nothing from now on. */
	public void close() {
		closed = true;
		objects.clear();
		numbers.clear();
		generics.clear();
		proxies.clear();
	}

	// ---------- to the script ----------

	public Object type(Class<?> type) {
		return give(types.computeIfAbsent(type, Members.Type::new));
	}

	/** A value for the script: what JavaScript has too as it is, everything else by its number. */
	public Object give(Object v) {
		return switch (v) {
			case null -> null;
			case Boolean b -> b;
			case String s -> s;
			case Character c -> c.toString();
			// A number that JavaScript would round stays in Java.
			case Long l when Math.abs(l) <= 1L << 53 -> l;
			case Integer i -> i;
			case Double d -> d;
			case Float f -> f;
			case Short s -> s;
			case Byte b -> b;
			case Members.Type t -> hold(types.computeIfAbsent(t.of(), c -> t));
			default -> hold(v);
		};
	}

	private Map<String, Object> hold(Object v) {
		Integer id = numbers.get(v);
		if (id == null) {
			if (objects.size() >= MOST) throw new ScriptError("TooMany", "the script holds " + MOST + " Java objects; wrap work that needs many in java.scope(() => ...), or let go of them with java.release");
			id = ++last;
			numbers.put(v, id);
			objects.put((int) id, v);
		}
		Map<String, Object> out = LinkedHashMap.newLinkedHashMap(2);
		out.put("$java", id);
		out.put("$type", Members.of(v).id);
		return out;
	}

	public Object get(Object id, String name) {
		Object o = object(id);
		Members m = Members.of(o);
		Object out = give(m.get(o, name));
		// What an event wants for its T is only written where the event is.
		if (out instanceof Map<?, ?> held && m.generic(name) instanceof ParameterizedType p) generics.put((int) held.get("$java"), p);
		return out;
	}

	public Object call(Object id, String name, List<?> args) throws Throwable {
		Object o = object(id);
		return give(Members.of(o).call(o, generics.get(((Number) id).intValue()), name, take(args)));
	}

	public int last() {
		return last;
	}

	public void release(int id) {
		Object o = objects.remove(id);
		if (o != null) numbers.remove(o);
		generics.remove(id);
	}

	/** Lets go of all that came after a number, but some; returns which. */
	public int[] releaseAfter(int from, List<Integer> kept) {
		int[] gone = objects.keySet().intStream().filter(id -> id > from && !kept.contains(id)).toArray();
		for (int id : gone) release(id);
		return gone;
	}

	// ---------- from the script ----------

	public Object object(Object id) {
		Object o = id instanceof Number n ? objects.get(n.intValue()) : null;
		if (o == null) throw new ScriptError("Gone", "that Java object was let go");
		return o;
	}

	/** A value of the script with Java's objects in their places. */
	public Object take(Object v) {
		return switch (v) {
			case Map<?, ?> m when m.containsKey("$java") -> new Convert.Held(object(m.get("$java")));
			case Map<?, ?> m when m.get("$function") instanceof Number n -> (Convert.Callback) type -> single(type, n.intValue());
			case Map<?, ?> m -> {
				Map<Object, Object> out = LinkedHashMap.newLinkedHashMap(m.size());
				m.forEach((k, x) -> out.put(k, take(x)));
				yield out;
			}
			case List<?> l -> take(l);
			case null, default -> v;
		};
	}

	public List<Object> take(List<?> l) {
		List<Object> out = new ArrayList<>(l.size());
		for (Object x : l) out.add(take(x));
		return out;
	}

	/** Everything in a collection, a map (as pairs), an array or whatever else can be gone through. */
	public List<Object> list(Object o) {
		Iterator<?> each = switch (o) {
			case Iterable<?> i -> i.iterator();
			case Map<?, ?> m -> m.entrySet().iterator();
			case Iterator<?> i -> i;
			case java.util.stream.BaseStream<?, ?> s -> s.iterator();
			case Object a when a.getClass().isArray() -> new Iterator<>() {
				private int at;

				@Override
				public boolean hasNext() {
					return at < java.lang.reflect.Array.getLength(a);
				}

				@Override
				public Object next() {
					return java.lang.reflect.Array.get(a, at++);
				}
			};
			default -> throw new ScriptError("TypeError", "a " + o.getClass().getSimpleName() + " is no list");
		};
		List<Object> out = new ArrayList<>(o instanceof Collection<?> c ? c.size() : 10);
		while (each.hasNext()) {
			if (out.size() == LONGEST_LIST) throw new ScriptError("RangeError", "java.list: more than " + LONGEST_LIST);
			Object v = each.next();
			out.add(o instanceof Map && v instanceof Map.Entry<?, ?> e ? Arrays.asList(give(e.getKey()), give(e.getValue())) : give(v));
		}
		return out;
	}

	public Object index(Object o, int i) {
		try {
			if (o instanceof List<?> l) return l.get(i);
			if (o.getClass().isArray()) return java.lang.reflect.Array.get(o, i);
		} catch (IndexOutOfBoundsException e) {
			return null;
		}
		throw new ScriptError("TypeError", "a " + o.getClass().getSimpleName() + " has no numbered items; java.list makes a list");
	}

	@SuppressWarnings("unchecked")
	public void setIndex(Object o, int i, Object value) {
		Class<?> each = o.getClass().isArray() ? o.getClass().componentType() : Object.class;
		if (Convert.cost(each, value) < 0) throw new ScriptError("TypeError", Convert.show(value) + " is no " + each.getSimpleName());
		if (o instanceof List<?> l) ((List<Object>) l).set(i, Convert.to(each, value));
		else if (o.getClass().isArray()) java.lang.reflect.Array.set(o, i, Convert.to(each, value));
		else throw new ScriptError("TypeError", "a " + o.getClass().getSimpleName() + " has no numbered items");
	}

	/** An array of a type, such as {@code int} or a class. */
	public Object array(Class<?> each, List<?> values) {
		Class<?> type = each.arrayType();
		if (Convert.cost(type, values) < 0) throw new ScriptError("TypeError", "java.array: not all of the values are " + each.getSimpleName());
		return Convert.to(type, values);
	}

	// ---------- functions ----------

	private Object single(Class<?> type, int function) {
		List<Method> open = open(type);
		if (open.size() != 1) throw new ScriptError("TypeError", type.getSimpleName() + " needs " + (open.isEmpty() ? "no function" : "functions for " + String.join(", ", open.stream().map(Method::getName).toList()) + "; make it with java.callback"));
		return proxies.computeIfAbsent(List.of(type, function), k -> implement(type, Map.of(open.getFirst().getName(), function), null));
	}

	/** The methods of an interface that somebody has to write. */
	private static List<Method> open(Class<?> type) {
		Map<String, Method> out = new LinkedHashMap<>();
		for (Method m : type.getMethods()) {
			if (Modifier.isAbstract(m.getModifiers()) && !ofObject(m)) out.putIfAbsent(m.getName(), m);
		}
		return List.copyOf(out.values());
	}

	private static boolean ofObject(Method m) {
		return switch (m.getName()) {
			case "toString", "hashCode" -> m.getParameterCount() == 0;
			case "equals" -> m.getParameterCount() == 1 && m.getParameterTypes()[0] == Object.class;
			default -> false;
		};
	}

	/** An object of an interface; {@code functions} is one for its single method, or several by name. */
	public Object callback(Class<?> type, Object functions, Object returns) {
		if (!type.isInterface()) throw new ScriptError("TypeError", "java.callback: " + type.getName() + " is no interface");
		Map<String, Integer> by = new HashMap<>();
		if (functions instanceof Map<?, ?> m && m.get("$function") instanceof Number n) {
			List<Method> open = open(type);
			if (open.size() != 1) throw new ScriptError("TypeError", "java.callback: " + type.getSimpleName() + " has " + open.size() + " methods to write; give an object with a function for each");
			by.put(open.getFirst().getName(), n.intValue());
		} else if (functions instanceof Map<?, ?> m) {
			m.forEach((name, f) -> {
				if (Arrays.stream(type.getMethods()).noneMatch(o -> o.getName().equals(name))) throw new ScriptError("TypeError", "java.callback: " + type.getSimpleName() + " has no " + name);
				if (f instanceof Map<?, ?> x && x.get("$function") instanceof Number n) by.put(name.toString(), n.intValue());
			});
		}
		for (Method m : open(type)) if (by.containsKey(m.getName())) Convert.result(m.getReturnType(), returns);
		return implement(type, by, returns);
	}

	private Object implement(Class<?> type, Map<String, Integer> functions, Object returns) {
		InvocationHandler handler = (self, m, args) -> {
			if (ofObject(m)) {
				return switch (m.getName()) {
					case "equals" -> self == args[0];
					case "hashCode" -> System.identityHashCode(self);
					default -> "a script's " + type.getSimpleName();
				};
			}
			Integer f = functions.get(m.getName());
			if (f == null && m.isDefault()) return InvocationHandler.invokeDefault(self, m, args);
			if (f != null && !closed) calls.call(f, args == null ? List.of() : Arrays.asList(args.clone()));
			return f == null ? Convert.nothing(m.getReturnType()) : Convert.result(m.getReturnType(), returns);
		};
		try {
			return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, handler);
		} catch (IllegalArgumentException e) {
			throw new ScriptError("TypeError", type.getName() + " can't be written by a script: " + e.getMessage());
		}
	}
}
