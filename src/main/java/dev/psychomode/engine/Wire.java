package dev.psychomode.engine;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Values between scripts and the game; the format is described in {@code native/src/wire.rs}. In Java they are null,
 * {@link Boolean}, {@link Number}, {@link String}, {@link List}, {@link Map}, {@code byte[]} and {@code int[]}.
 */
public final class Wire {
	private Wire() {}

	/** A growing little-endian buffer. */
	public static final class Writer {
		private byte[] bytes = new byte[4096];
		private ByteBuffer view = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);

		public Writer clear() {
			view.clear();
			return this;
		}

		public int size() {
			return view.position();
		}

		public byte[] array() {
			return bytes;
		}

		private ByteBuffer room(int n) {
			if (view.remaining() < n) {
				int at = view.position();
				bytes = Arrays.copyOf(bytes, Math.max(bytes.length * 2, at + n));
				view = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
				view.position(at);
			}
			return view;
		}

		private void text(String s) {
			byte[] utf8 = s.getBytes(StandardCharsets.UTF_8);
			room(4 + utf8.length).putInt(utf8.length).put(utf8);
		}

		public Writer value(Object v) {
			switch (v) {
				case null -> room(1).put((byte) 1);
				case Boolean b -> room(1).put((byte) (b ? 3 : 2));
				case Number n -> room(9).put((byte) 4).putDouble(n.doubleValue());
				case CharSequence s -> {
					room(1).put((byte) 5);
					text(s.toString());
				}
				case Iterable<?> items -> {
					int at = size();
					room(5).put((byte) 6).putInt(0);
					int n = 0;
					for (Object item : items) {
						value(item);
						n++;
					}
					view.putInt(at + 1, n);
				}
				case Map<?, ?> fields -> {
					room(5).put((byte) 7).putInt(fields.size());
					fields.forEach((k, item) -> {
						text(String.valueOf(k));
						value(item);
					});
				}
				case byte[] b -> room(5 + b.length).put((byte) 8).putInt(b.length).put(b);
				case int[] ints -> {
					ByteBuffer out = room(5 + ints.length * 4);
					out.put((byte) 9).putInt(ints.length);
					for (int i : ints) out.putInt(i);
				}
				case double[] numbers -> {
					room(5).put((byte) 6).putInt(numbers.length);
					for (double d : numbers) value(d);
				}
				case Throwable t -> error(t);
				default -> value(v.toString());
			}
			return this;
		}

		public Writer error(Throwable t) {
			room(1).put((byte) 10);
			text(t instanceof ScriptError e ? e.name : "Error");
			text(t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage());
			return this;
		}
	}

	private static String text(ByteBuffer in) {
		byte[] utf8 = new byte[in.getInt()];
		in.get(utf8);
		return new String(utf8, StandardCharsets.UTF_8);
	}

	public static Object read(ByteBuffer in) {
		return switch (in.get()) {
			case 2 -> false;
			case 3 -> true;
			case 4 -> in.getDouble();
			case 5 -> text(in);
			case 6 -> {
				int n = in.getInt();
				List<Object> items = new ArrayList<>(Math.min(n, in.remaining()));
				for (int i = 0; i < n; i++) items.add(read(in));
				yield items;
			}
			case 7 -> {
				int n = in.getInt();
				Map<String, Object> fields = LinkedHashMap.newLinkedHashMap(Math.min(n, in.remaining()));
				for (int i = 0; i < n; i++) {
					String key = text(in);
					fields.put(key, read(in));
				}
				yield fields;
			}
			case 8 -> {
				byte[] b = new byte[in.getInt()];
				in.get(b);
				yield b;
			}
			case 10 -> {
				String name = text(in);
				yield name + ": " + text(in);
			}
			default -> null;
		};
	}
}
