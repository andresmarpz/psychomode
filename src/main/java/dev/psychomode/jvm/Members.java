package dev.psychomode.jvm;

import dev.psychomode.engine.ScriptError;

import java.lang.reflect.AccessibleObject;
import java.lang.reflect.Constructor;
import java.lang.reflect.Executable;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.TypeVariable;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** The members of a class by name, private and inherited ones too: of its objects, or the static ones of the class itself. */
public final class Members {
	/** A class as a script holds it, to reach its static members. {@link Class} itself is an object like any other. */
	public record Type(Class<?> of) {
		@Override
		public String toString() {
			return of.getName();
		}
	}

	private static final Map<Class<?>, Members> OBJECTS = new ConcurrentHashMap<>();
	private static final Map<Class<?>, Members> TYPES = new ConcurrentHashMap<>();
	private static final List<Members> ALL = new ArrayList<>();
	private static final Object NONE = new Object();

	final Class<?> type;
	private final boolean statics;
	/** What a script calls this kind of object. */
	public final int id;
	private final Map<String, Object> found = new ConcurrentHashMap<>();

	private Members(Class<?> type, boolean statics) {
		this.type = type;
		this.statics = statics;
		synchronized (ALL) {
			id = ALL.size();
			ALL.add(this);
		}
	}

	public static Members of(Object object) {
		return object instanceof Type t ? TYPES.computeIfAbsent(t.of, c -> new Members(c, true)) : OBJECTS.computeIfAbsent(object.getClass(), c -> new Members(c, false));
	}

	public static Members byId(int id) {
		synchronized (ALL) {
			if (id < 0 || id >= ALL.size()) throw new ScriptError("there is no such kind of object");
			return ALL.get(id);
		}
	}

	// ---------- finding ----------

	/** The class, those it extends, and then every interface: the nearest first. */
	private static List<Class<?>> line(Class<?> type) {
		Set<Class<?>> out = new LinkedHashSet<>();
		for (Class<?> c = type; c != null; c = c.getSuperclass()) out.add(c);
		for (Class<?> c : List.copyOf(out)) interfaces(c, out);
		if (type.isInterface()) out.add(Object.class);
		return List.copyOf(out);
	}

	private static void interfaces(Class<?> type, Set<Class<?>> out) {
		for (Class<?> i : type.getInterfaces()) if (out.add(i)) interfaces(i, out);
	}

	private static boolean usable(AccessibleObject o) {
		return o.trySetAccessible();
	}

	private boolean fits(int modifiers) {
		return !statics || Modifier.isStatic(modifiers);
	}

	/** An array of {@link Executable}s that a call chooses from, a {@link Field}, a {@link Class}, or null. */
	private Object find(String name) {
		Object o = found.get(name);
		if (o == null) {
			o = look(name);
			found.put(name, o == null ? o = NONE : o);
		}
		return o == NONE ? null : o;
	}

	private Object look(String name) {
		int bracket = name.indexOf('(');
		if (bracket >= 0) {
			// One overload, by the types in brackets.
			if (!(find(name.substring(0, bracket)) instanceof Executable[] all)) return null;
			List<String> types = Arrays.stream(name.substring(bracket + 1).replace(")", "").split(",")).map(String::strip).filter(s -> !s.isEmpty()).toList();
			Executable[] one = Arrays.stream(all).filter(e -> named(e.getParameterTypes(), types)).toArray(Executable[]::new);
			return one.length == 0 ? null : one;
		}
		if (statics && name.equals("new")) {
			Executable[] all = Arrays.stream(type.getDeclaredConstructors()).filter(Members::usable).toArray(Executable[]::new);
			return all.length == 0 ? null : all;
		}
		Map<List<Class<?>>, Method> methods = new LinkedHashMap<>();
		for (Class<?> c : line(type)) {
			for (Method m : c.getDeclaredMethods()) {
				if (!m.getName().equals(name) || !fits(m.getModifiers())) continue;
				Method before = methods.get(List.of(m.getParameterTypes()));
				// Bridges are the compiler's copies; the real one is beside them.
				if (before != null && !(before.isBridge() && before.getDeclaringClass() == c)) continue;
				if (usable(m)) methods.put(List.of(m.getParameterTypes()), m);
			}
		}
		if (!methods.isEmpty()) return methods.values().toArray(Executable[]::new);
		return field(name) instanceof Field f ? f : statics ? nested(name) : null;
	}

	private Object field(String name) {
		for (Class<?> c : line(type)) {
			for (Field f : c.getDeclaredFields()) if (f.getName().equals(name) && fits(f.getModifiers()) && usable(f)) return f;
		}
		return null;
	}

	private Class<?> nested(String name) {
		if (name.equals("class")) return Class.class;
		for (Class<?> c : type.getDeclaredClasses()) if (c.getSimpleName().equals(name)) return c;
		return null;
	}

	private static boolean named(Class<?>[] types, List<String> names) {
		if (types.length != names.size()) return false;
		for (int i = 0; i < types.length; i++) if (!types[i].getSimpleName().equals(names.get(i)) && !types[i].getTypeName().equals(names.get(i))) return false;
		return true;
	}

	// ---------- using ----------

	/** Whether a name is a method; an error when it is nothing. */
	public boolean method(String name) {
		if (type.isArray() && name.equals("length")) return false;
		Object m = find(name);
		if (m == null) throw unknown(name);
		return m instanceof Executable[];
	}

	public boolean has(String name) {
		return type.isArray() && name.equals("length") || find(name) != null;
	}

	public Object get(Object object, String name) {
		if (type.isArray() && name.equals("length")) return java.lang.reflect.Array.getLength(object);
		Object m = find(name) instanceof Executable[] ? field(name) : find(name);
		if (m == Class.class && name.equals("class")) return type;
		if (m instanceof Class<?> c) return new Type(c);
		if (!(m instanceof Field f)) throw unknown(name);
		try {
			return f.get(object);
		} catch (IllegalAccessException e) {
			throw new ScriptError(f.getName() + " of " + type.getName() + " can't be read");
		}
	}

	/** What stands in the brackets of a field's type, as in {@code Event<Join>}; null when there is nothing. */
	public ParameterizedType generic(String name) {
		return find(name) instanceof Field f && f.getGenericType() instanceof ParameterizedType p ? p : null;
	}

	/** The classes of the parameters, where the brackets of the object's type are known also those in place of a T. */
	private static Class<?>[] types(Executable e, ParameterizedType known) {
		Class<?>[] out = e.getParameterTypes();
		java.lang.reflect.Type[] generic = e.getGenericParameterTypes();
		if (known == null || generic.length != out.length) return out;
		for (int i = 0; i < out.length; i++) if (generic[i] instanceof TypeVariable<?> v && meant(e.getDeclaringClass(), v, known) instanceof Class<?> c) out[i] = c;
		return out;
	}

	private static Class<?> meant(Class<?> in, TypeVariable<?> v, ParameterizedType known) {
		if (in == known.getRawType()) {
			int i = List.of(in.getTypeParameters()).indexOf(v);
			return i < 0 ? null : known.getActualTypeArguments()[i] instanceof Class<?> c ? c : known.getActualTypeArguments()[i] instanceof ParameterizedType p ? (Class<?>) p.getRawType() : null;
		}
		for (java.lang.reflect.Type up : Stream.concat(Stream.ofNullable(in.getGenericSuperclass()), Arrays.stream(in.getGenericInterfaces())).toList()) {
			if (!(up instanceof ParameterizedType p)) continue;
			int i = List.of(p.getActualTypeArguments()).indexOf(v);
			Class<?> found = i < 0 ? null : meant((Class<?>) p.getRawType(), ((Class<?>) p.getRawType()).getTypeParameters()[i], known);
			if (found != null) return found;
		}
		return null;
	}

	public void set(Object object, String name, Object value) {
		if (!(field(name) instanceof Field f)) throw unknown(name);
		if (Convert.cost(f.getType(), value) < 0) throw new ScriptError("TypeError", type.getSimpleName() + "." + name + " is of type " + f.getType().getSimpleName() + ", which " + Convert.show(value) + " is not");
		try {
			f.set(object, Convert.to(f.getType(), value));
		} catch (IllegalAccessException e) {
			throw new ScriptError(f.getName() + " of " + type.getName() + " is final");
		}
	}

	/** Calls a method, or a constructor by the name {@code new}; {@code known} is what {@link #generic} said where the object came from. */
	public Object call(Object object, ParameterizedType known, String name, List<?> args) throws Throwable {
		if (!(find(name) instanceof Executable[] all)) throw unknown(name);
		Executable e = choose(name, all, known, args);
		Object[] given = Convert.arguments(types(e, known), e.isVarArgs(), args);
		try {
			return e instanceof Constructor<?> c ? c.newInstance(given) : ((Method) e).invoke(object instanceof Type ? null : object, given);
		} catch (InvocationTargetException x) {
			throw x.getCause();
		} catch (InstantiationException x) {
			throw new ScriptError("TypeError", type.getSimpleName() + " is abstract, so there is no new one of it");
		}
	}

	private Executable choose(String name, Executable[] all, ParameterizedType known, List<?> args) {
		Executable best = null, other = null;
		int least = Integer.MAX_VALUE;
		for (Executable e : all) {
			int cost = Convert.cost(types(e, known), e.isVarArgs(), args);
			if (cost < 0 || cost > least) continue;
			if (cost == least && best != null) {
				if (closer(best, e)) continue;
				other = closer(e, best) ? null : best;
			} else {
				other = null;
			}
			least = cost;
			best = e;
		}
		if (best != null && other == null) return best;
		String given = args.stream().map(Convert::show).collect(Collectors.joining(", "));
		if (best != null) throw new ScriptError("TypeError", name + "(" + given + ") may be " + show(best) + " or " + show(other) + "; choose with [\"" + name + types(best) + "\"](...)");
		throw new ScriptError("TypeError", type.getSimpleName() + " has no " + name + "(" + given + "), but " + Arrays.stream(all).map(Members::show).limit(12).collect(Collectors.joining("; "))
			+ (args.stream().anyMatch(Convert.Callback.class::isInstance) ? ". A function needs an interface to stand for: java.callback(type, fn)" : ""));
	}

	/** Whether everything the first takes, the second takes too. */
	private static boolean closer(Executable a, Executable b) {
		Class<?>[] u = a.getParameterTypes(), v = b.getParameterTypes();
		if (u.length != v.length) return u.length > v.length;
		for (int i = 0; i < u.length; i++) if (!v[i].isAssignableFrom(u[i])) return false;
		return true;
	}

	// ---------- telling ----------

	private ScriptError unknown(String name) {
		Set<String> names = new TreeSet<>();
		String plain = name.replaceAll("\\(.*", "").toLowerCase();
		for (Class<?> c : line(type)) {
			for (Method m : c.getDeclaredMethods()) if (fits(m.getModifiers()) && !m.isSynthetic()) names.add(m.getName());
			for (Field f : c.getDeclaredFields()) if (fits(f.getModifiers()) && !f.isSynthetic()) names.add(f.getName());
		}
		List<String> near = names.stream().filter(n -> distance(n.toLowerCase(), plain) <= 2 || plain.length() > 2 && (n.toLowerCase().contains(plain) || n.length() > 3 && plain.contains(n.toLowerCase())))
			.sorted(Comparator.comparingInt(n -> distance(n.toLowerCase(), plain))).limit(6).toList();
		return new ScriptError("TypeError", type.getSimpleName() + " has no " + (statics ? "static " : "") + name + (near.isEmpty() ? "; java.describe shows what it has" : "; it has " + String.join(", ", near)));
	}

	private static int distance(String a, String b) {
		int[] row = new int[b.length() + 1];
		for (int j = 0; j <= b.length(); j++) row[j] = j;
		for (int i = 1; i <= a.length(); i++) {
			int corner = row[0]++;
			for (int j = 1; j <= b.length(); j++) {
				int up = row[j];
				row[j] = Math.min(Math.min(up, row[j - 1]) + 1, corner + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
				corner = up;
			}
		}
		return row[b.length()];
	}

	/** A type without its packages. */
	static String name(java.lang.reflect.Type t) {
		return t.getTypeName().replaceAll("\\b[a-z_][\\w]*\\.", "").replace('$', '.');
	}

	private static String types(Executable e) {
		return Arrays.stream(e.getParameterTypes()).map(Class::getSimpleName).collect(Collectors.joining(", ", "(", ")"));
	}

	private static String show(Executable e) {
		String params = Arrays.stream(e.getGenericParameterTypes()).map(Members::name).collect(Collectors.joining(", ", "(", ")"));
		String fixed = Modifier.isStatic(e.getModifiers()) ? "static " : "";
		return e instanceof Method m ? fixed + name(m.getGenericReturnType()) + " " + m.getName() + params : "new" + params;
	}

	/** What a class has, as written in Java: only its own members, or with a filter also inherited ones whose name or type has that part. */
	public static String describe(Class<?> type, String filter) {
		StringBuilder out = new StringBuilder();
		String part = filter == null ? "" : filter.toLowerCase();
		List<String> more = new ArrayList<>();
		for (Class<?> c : line(type)) {
			if (c == Object.class) continue;
			if (filter == null && c != type) {
				more.add(name(c));
				continue;
			}
			List<String> lines = new ArrayList<>();
			if (c == type) for (Constructor<?> n : c.getDeclaredConstructors()) lines.add(show(n));
			for (Field f : c.getDeclaredFields()) if (!f.isSynthetic()) lines.add((Modifier.isStatic(f.getModifiers()) ? "static " : "") + name(f.getGenericType()) + " " + f.getName());
			for (Method m : c.getDeclaredMethods()) if (!m.isSynthetic()) lines.add(show(m));
			if (c == type) for (Class<?> n : c.getDeclaredClasses()) if (!n.isSynthetic() && !n.isAnonymousClass()) lines.add("class " + n.getSimpleName());
			List<String> shown = lines.stream().filter(l -> l.toLowerCase().contains(part)).distinct().sorted(Comparator.comparing(l -> l.contains("("))).toList();
			if (!shown.isEmpty()) out.append(c.isInterface() ? "interface " : "class ").append(c.getName()).append('\n');
			for (String l : shown) out.append("  ").append(l).append('\n');
		}
		if (!more.isEmpty()) out.append("and what it inherits from ").append(String.join(", ", more)).append("; give a part of a name to find it there");
		return out.isEmpty() ? type.getName() + " has nothing with \"" + filter + "\"" : out.toString().stripTrailing();
	}
}
