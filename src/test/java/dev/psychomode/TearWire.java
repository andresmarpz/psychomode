package dev.psychomode;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import dev.psychomode.engine.Engine;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Sends a value from Java to a script on every way there is, and back. In JSON a value is null, a boolean or an object
 * with one field: {@code n} a number as text, {@code s} text, {@code l} a list, {@code m} a map as pairs, {@code b}
 * bytes, {@code i} an {@code int[]}, {@code u} undefined, and {@code d} so many lists in one another, as Gson reads no deeper than 255.
 */
final class TearWire {
	private TearWire() {}

	/** Tells what it got twice: described in its own words, and as it is. */
	private static final String SCRIPT = """
		const tell = (v) => v === null || typeof v === 'boolean' ? v : v === undefined ? { u: true }
		  : typeof v === 'number' ? { n: Object.is(v, -0) ? '-0' : String(v) } : typeof v === 'string' ? { s: v }
		  : v instanceof Uint8Array ? { b: [...v] } : v instanceof Int32Array ? { i: [...v] }
		  : Array.isArray(v) ? { l: v.map(tell) } : { m: Object.entries(v).map(([k, x]) => [k, tell(x)]) }
		const got = (way, v) => {
		  let seen
		  // Its own words for a value are twice as deep, and may be too deep for JSON where the value is not.
		  try { seen = JSON.stringify(tell(v)) } catch { seen = 'deep' }
		  out(way, seen, v)
		}
		on('sent', (v) => got('event', v))
		while (true) {
		  try { got('later', await later()) } catch (e) { out('later', 'error', String(e.message)) }
		  try { got('now', now()) } catch (e) { out('now', 'error', String(e.message)) }
		}
		""";

	private static Object sent;
	private static long asking;
	private static JsonObject got;
	private static String ended;

	static Object send(JsonObject request) throws Exception {
		if (!Engine.ready()) start();
		for (int i = 0; i < 100 && asking == 0; i++) Engine.pump(false, 4000);
		sent = value(request.get("value"));
		got = new JsonObject();
		// An event that can't be read is dropped, so the other two are waited for first.
		Engine.event(0, "sent", sent);
		long call = asking;
		asking = 0;
		Engine.resolve(call, sent);
		for (int i = 0; i < 100 && asking == 0 && ended == null; i++) Engine.pump(false, 4000);
		if (ended != null) throw new IllegalStateException("the script ended: " + ended);
		return got;
	}

	private static void start() throws Exception {
		Path dir = Files.createTempDirectory("psychomode-tear");
		Engine.load(new Engine.Host() {
			@Override
			public Object call(long script, int function, long call, List<Object> args) {
				switch (function) {
					case 0 -> {
						return sent;
					}
					case 1 -> {
						asking = call;
						return Engine.PENDING;
					}
					default -> {
						JsonObject o = new JsonObject();
						o.addProperty("seen", (String) args.get(1));
						o.add("back", json(args.get(2)));
						got.add((String) args.getFirst(), o);
						return null;
					}
				}
			}

			@Override
			public void cancel(long call) {}

			@Override
			public void log(long script, int level, String text) {
				System.err.println(text);
			}

			@Override
			public void exit(long script, boolean ok, Object value) {
				ended = String.valueOf(value);
			}

			@Override
			public String text(long script, long object) {
				return "object " + object;
			}
		}, "s now\na later\ns out\n", dir, dir.resolve("native"));
		Engine.start("wire.js", SCRIPT, Map.of());
	}

	private static Object value(JsonElement e) {
		if (e.isJsonNull()) return null;
		if (e.isJsonPrimitive()) return e.getAsBoolean();
		var field = e.getAsJsonObject().entrySet().iterator().next();
		JsonElement v = field.getValue();
		return switch (field.getKey()) {
			case "n" -> Double.valueOf(v.getAsString());
			case "s" -> v.getAsString();
			case "l" -> {
				List<Object> out = new ArrayList<>();
				for (JsonElement x : v.getAsJsonArray()) out.add(value(x));
				yield out;
			}
			case "m" -> {
				Map<String, Object> out = new LinkedHashMap<>();
				for (JsonElement x : v.getAsJsonArray()) out.put(x.getAsJsonArray().get(0).getAsString(), value(x.getAsJsonArray().get(1)));
				yield out;
			}
			case "b" -> {
				byte[] out = new byte[v.getAsJsonArray().size()];
				for (int i = 0; i < out.length; i++) out[i] = (byte) v.getAsJsonArray().get(i).getAsInt();
				yield out;
			}
			case "d" -> {
				Object out = null;
				for (int i = 0; i < v.getAsInt(); i++) out = java.util.Collections.singletonList(out);
				yield out;
			}
			case "i" -> v.getAsJsonArray().asList().stream().mapToInt(JsonElement::getAsInt).toArray();
			default -> throw new IllegalArgumentException(e.toString());
		};
	}

	private static JsonElement json(Object v) {
		JsonObject out = new JsonObject();
		switch (v) {
			case null -> {
				return JsonNull.INSTANCE;
			}
			case Boolean b -> {
				return new JsonPrimitive(b);
			}
			case Double d -> out.addProperty("n", d.toString());
			case String s -> out.addProperty("s", s);
			case List<?> l -> {
				JsonArray items = new JsonArray();
				l.forEach(x -> items.add(json(x)));
				out.add("l", items);
			}
			case Map<?, ?> m -> {
				JsonArray items = new JsonArray();
				m.forEach((k, x) -> {
					JsonArray pair = new JsonArray();
					pair.add((String) k);
					pair.add(json(x));
					items.add(pair);
				});
				out.add("m", items);
			}
			case byte[] bytes -> {
				JsonArray items = new JsonArray();
				for (byte b : bytes) items.add(b & 0xFF);
				out.add("b", items);
			}
			default -> throw new IllegalArgumentException("Java got a " + v.getClass());
		}
		return out;
	}
}
