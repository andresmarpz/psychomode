package dev.psychomode.api;

import dev.psychomode.engine.ScriptError;
import dev.psychomode.plugin.Call;
import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** The arguments of one call, read with errors that say what was expected. */
public record Args(String function, Run run, long call, List<Object> values) implements Call {
	public Object get(int i) {
		return i < values.size() ? values.get(i) : null;
	}

	public boolean has(int i) {
		return get(i) != null;
	}

	public ScriptError bad(int i, String expected) {
		Object v = get(i);
		return new ScriptError("TypeError", function + ": argument " + (i + 1) + " must be " + expected + ", not " + (v == null ? "nothing" : v instanceof String ? "\"" + v + "\"" : v));
	}

	public double num(int i) {
		if (get(i) instanceof Number n && Double.isFinite(n.doubleValue())) return n.doubleValue();
		throw bad(i, "a number");
	}

	public double num(int i, double otherwise) {
		return has(i) ? num(i) : otherwise;
	}

	public String text(int i) {
		if (get(i) instanceof String s) return s;
		throw bad(i, "a text");
	}

	/** An item or block name, or a list of them. */
	public Object name(int i) {
		Object v = get(i);
		if (v instanceof String || v instanceof List<?> l && !l.isEmpty() && l.stream().allMatch(String.class::isInstance)) return v;
		throw bad(i, "a name such as \"oak_log\", \"#logs\" or \"*_log\", or a list of names");
	}

	/** Options with these names. Another one is an error, as it would do nothing and nobody would know. */
	public Options options(int i, String... names) {
		Options o = anyOptions(i);
		for (Object name : o.values.keySet()) {
			if (!List.of(names).contains(name)) throw new ScriptError("TypeError", function + ": there is no option \"" + name + "\", only " + String.join(", ", names));
		}
		return o;
	}

	public Options anyOptions(int i) {
		Object v = get(i);
		if (v == null) return new Options(function, Map.of());
		if (v instanceof Map<?, ?> m) return new Options(function, m);
		throw bad(i, "options such as { }");
	}

	public Vec3 point(int i) {
		Vec3 v = point(get(i));
		if (v == null) throw bad(i, "a position such as { x: 1, y: 64, z: 1 }");
		return v;
	}

	public BlockPos block(int i) {
		return BlockPos.containing(point(i));
	}

	/** {@code {x, y, z}} or {@code [x, y, z]}, or null. */
	public static Vec3 point(Object v) {
		if (v instanceof Map<?, ?> m && m.get("x") instanceof Number x && m.get("y") instanceof Number y && m.get("z") instanceof Number z) {
			return new Vec3(x.doubleValue(), y.doubleValue(), z.doubleValue());
		}
		if (v instanceof List<?> l && l.size() == 3 && l.get(0) instanceof Number x && l.get(1) instanceof Number y && l.get(2) instanceof Number z) {
			return new Vec3(x.doubleValue(), y.doubleValue(), z.doubleValue());
		}
		return null;
	}

	/** One position or a list of them. */
	public List<BlockPos> blocks(int i) {
		Vec3 one = point(get(i));
		if (one != null) return List.of(BlockPos.containing(one));
		if (get(i) instanceof List<?> many && !many.isEmpty()) {
			List<BlockPos> out = new ArrayList<>(many.size());
			for (Object o : many) {
				Vec3 v = point(o);
				if (v == null) throw bad(i, "positions such as { x: 1, y: 64, z: 1 }");
				out.add(BlockPos.containing(v));
			}
			return out;
		}
		throw bad(i, "a position such as { x: 1, y: 64, z: 1 }, or a list of them");
	}

	/** An entity: its id, or the object {@code world.entities} gave. Null when it is something else. */
	public Integer entity(int i) {
		Object v = get(i);
		if (v instanceof Map<?, ?> m && m.get("id") instanceof Number n && m.containsKey("uuid")) return n.intValue();
		return v instanceof Number n ? n.intValue() : null;
	}

	public int someEntity(int i) {
		Integer e = entity(i);
		if (e == null) throw bad(i, "an entity from world.entities, or its id");
		return e;
	}

	public static LocalPlayer player() {
		LocalPlayer p = Minecraft.getInstance().player;
		if (p == null) throw new ScriptError("NoWorld", "not in a world");
		return p;
	}

	public static Map<String, Object> map(Object... pairs) {
		Map<String, Object> out = LinkedHashMap.newLinkedHashMap(pairs.length / 2);
		for (int i = 0; i < pairs.length; i += 2) out.put((String) pairs[i], pairs[i + 1]);
		return out;
	}

	public static Map<String, Object> at(BlockPos p) {
		return map("x", p.getX(), "y", p.getY(), "z", p.getZ());
	}

	/** An options object. */
	public record Options(String function, Map<?, ?> values) {
		public Object get(String key) {
			return values.get(key);
		}

		public boolean flag(String key, boolean otherwise) {
			Object v = values.get(key);
			return v == null ? otherwise : !Boolean.FALSE.equals(v);
		}

		public double num(String key, double otherwise) {
			Object v = values.get(key);
			if (v == null) return otherwise;
			if (v instanceof Number n) return n.doubleValue();
			throw new ScriptError("TypeError", function + ": " + key + " must be a number");
		}

		public String text(String key, String otherwise) {
			Object v = values.get(key);
			return v == null ? otherwise : v.toString();
		}

		public BlockPos block(String key) {
			Object v = values.get(key);
			if (v == null) return null;
			Vec3 p = point(v);
			if (p == null) throw new ScriptError("TypeError", function + ": " + key + " must be a position such as { x: 1, y: 64, z: 1 }");
			return BlockPos.containing(p);
		}
	}
}
