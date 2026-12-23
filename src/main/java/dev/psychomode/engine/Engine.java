package dev.psychomode.engine;

import java.io.IOException;
import java.io.InputStream;
import java.lang.foreign.Arena;
import java.lang.foreign.FunctionDescriptor;
import java.lang.foreign.Linker;
import java.lang.foreign.MemorySegment;
import java.lang.foreign.SymbolLookup;
import java.lang.foreign.ValueLayout;
import java.lang.invoke.MethodHandle;
import java.lang.invoke.MethodHandles;
import java.lang.invoke.MethodType;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;

import static java.lang.foreign.ValueLayout.ADDRESS;
import static java.lang.foreign.ValueLayout.JAVA_BYTE;
import static java.lang.foreign.ValueLayout.JAVA_INT;
import static java.lang.foreign.ValueLayout.JAVA_LONG;

/** The native script engine ({@code native/src/lib.rs}). Everything here but {@link #check} is for the client thread only. */
public final class Engine {
	private static final int ABI = 3;

	/** What the engine calls back. */
	public interface Host {
		/** Runs function {@code function} for a script. For an asynchronous one {@code call} is not 0. */
		Object call(long script, int function, long call, List<Object> args);

		void cancel(long call);

		void log(long script, int level, String text);

		void exit(long script, boolean ok, Object value);

		/** The text of one of the game's objects a script holds. */
		String text(long script, long object);
	}

	/** What {@link Host#call} returns for an asynchronous call that goes on; {@link #resolve} ends it. */
	public static final Object PENDING = new Object();

	private static Host host;
	private static final Wire.Writer OUT = new Wire.Writer();
	private static final Wire.Writer RESULT = new Wire.Writer();
	private static MemorySegment result = MemorySegment.NULL;
	private static MemorySegment scratch = MemorySegment.NULL;

	private static MethodHandle start;
	private static MethodHandle stop;
	private static MethodHandle pause;
	private static MethodHandle pump;
	private static MethodHandle resolve;
	private static MethodHandle wants;
	private static MethodHandle event;
	private static MethodHandle check;
	private static MethodHandle drop;

	private Engine() {}

	/** Loads the engine. {@code functions} are lines {@code s path} or {@code a path}, whose ids are their order. */
	public static void load(Host host, String functions, Path scripts, Path nativeDir) throws Exception {
		Engine.host = host;
		Linker linker = Linker.nativeLinker();
		SymbolLookup library = SymbolLookup.libraryLookup(unpack(nativeDir), Arena.global());
		int abi;
		try {
			abi = (int) down(linker, library, "ps_abi", FunctionDescriptor.of(JAVA_INT)).invokeExact();
		} catch (Throwable t) {
			throw new IllegalStateException(t);
		}
		if (abi != ABI) throw new IllegalStateException("the native engine has version " + abi + ", not " + ABI);

		start = down(linker, library, "ps_start", FunctionDescriptor.of(JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG));
		stop = down(linker, library, "ps_stop", FunctionDescriptor.ofVoid(JAVA_LONG));
		pause = down(linker, library, "ps_pause", FunctionDescriptor.ofVoid(JAVA_LONG, JAVA_INT));
		pump = down(linker, library, "ps_pump", FunctionDescriptor.of(JAVA_INT, JAVA_INT, JAVA_LONG));
		resolve = down(linker, library, "ps_resolve", FunctionDescriptor.ofVoid(JAVA_LONG, ADDRESS, JAVA_LONG));
		wants = down(linker, library, "ps_wants", FunctionDescriptor.of(JAVA_INT, ADDRESS, JAVA_LONG));
		check = down(linker, library, "ps_check", FunctionDescriptor.of(ADDRESS, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS));
		drop = down(linker, library, "ps_drop", FunctionDescriptor.ofVoid(ADDRESS, JAVA_LONG));
		event = down(linker, library, "ps_event", FunctionDescriptor.ofVoid(JAVA_LONG, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG));

		MethodHandles.Lookup lookup = MethodHandles.lookup();
		MemorySegment callbacks = Arena.global().allocate(ADDRESS, 6);
		callbacks.setAtIndex(ADDRESS, 0, up(linker, lookup, "onCall", FunctionDescriptor.of(JAVA_LONG, JAVA_LONG, JAVA_INT, JAVA_LONG, ADDRESS, JAVA_LONG)));
		callbacks.setAtIndex(ADDRESS, 1, up(linker, lookup, "onResult", FunctionDescriptor.of(ADDRESS)));
		callbacks.setAtIndex(ADDRESS, 2, up(linker, lookup, "onCancel", FunctionDescriptor.ofVoid(JAVA_LONG)));
		callbacks.setAtIndex(ADDRESS, 3, up(linker, lookup, "onLog", FunctionDescriptor.ofVoid(JAVA_LONG, JAVA_INT, ADDRESS, JAVA_LONG)));
		callbacks.setAtIndex(ADDRESS, 4, up(linker, lookup, "onExit", FunctionDescriptor.ofVoid(JAVA_LONG, JAVA_INT, ADDRESS, JAVA_LONG)));

		callbacks.setAtIndex(ADDRESS, 5, up(linker, lookup, "onText", FunctionDescriptor.of(JAVA_LONG, JAVA_LONG, JAVA_LONG)));

		MethodHandle init = down(linker, library, "ps_init", FunctionDescriptor.of(JAVA_INT, ADDRESS, ADDRESS, JAVA_LONG, ADDRESS, JAVA_LONG));
		try (Arena arena = Arena.ofConfined()) {
			MemorySegment f = bytes(arena, functions);
			MemorySegment d = bytes(arena, scripts.toAbsolutePath().toString());
			int failed = (int) init.invokeExact(callbacks, f, f.byteSize(), d, d.byteSize());
			if (failed != 0) throw new IllegalStateException("the native engine did not start");
		} catch (RuntimeException | Error e) {
			throw e;
		} catch (Throwable t) {
			throw new IllegalStateException(t);
		}
	}

	/** Whether it is loaded. */
	public static boolean ready() {
		return event != null;
	}

	private static MethodHandle down(Linker linker, SymbolLookup library, String name, FunctionDescriptor type) {
		return linker.downcallHandle(library.findOrThrow(name), type);
	}

	private static MemorySegment up(Linker linker, MethodHandles.Lookup lookup, String name, FunctionDescriptor type) throws Exception {
		MethodType java = type.toMethodType();
		return linker.upcallStub(lookup.findStatic(Engine.class, name, java), type, Arena.global());
	}

	/** Copies this platform's library out of the jar, under its hash, so a running game never holds an update back. */
	private static Path unpack(Path dir) throws Exception {
		String os = System.getProperty("os.name").toLowerCase(Locale.ROOT);
		String arch = System.getProperty("os.arch").toLowerCase(Locale.ROOT);
		boolean arm = arch.contains("aarch64") || arch.contains("arm64");
		String platform = (os.contains("win") ? "windows" : os.contains("mac") ? "macos" : "linux") + (arm ? "-aarch64" : "-x86_64");
		String file = os.contains("win") ? "psychomode.dll" : os.contains("mac") ? "libpsychomode.dylib" : "libpsychomode.so";
		byte[] library;
		try (InputStream in = Engine.class.getResourceAsStream("/natives/" + platform + "/" + file)) {
			if (in == null) throw new IOException("this Psychomode jar has no engine for " + platform);
			library = in.readAllBytes();
		}
		String hash = HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(library), 0, 8);
		Path target = dir.resolve(hash + "-" + file);
		if (!Files.exists(target) || Files.size(target) != library.length) {
			Files.createDirectories(dir);
			Path part = Files.createTempFile(dir, "engine", ".part");
			Files.write(part, library);
			Files.move(part, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		}
		return target;
	}

	private static MemorySegment bytes(Arena arena, String s) {
		return arena.allocateFrom(JAVA_BYTE, s.getBytes(StandardCharsets.UTF_8));
	}

	/** {@code out} as native memory, valid until the next call of this. */
	private static MemorySegment lend(Wire.Writer out) {
		int n = out.size();
		if (scratch.byteSize() < n) scratch = Arena.ofAuto().allocate(Math.max(4096L, n * 2L));
		MemorySegment.copy(out.array(), 0, scratch, JAVA_BYTE, 0, n);
		return scratch;
	}

	// ---------- to the engine ----------

	public static long start(String name, String code, Object args) {
		try (Arena arena = Arena.ofConfined()) {
			MemorySegment n = bytes(arena, name);
			MemorySegment c = bytes(arena, code);
			OUT.clear().value(args);
			MemorySegment a = arena.allocate(Math.max(1, OUT.size()));
			MemorySegment.copy(OUT.array(), 0, a, JAVA_BYTE, 0, OUT.size());
			return (long) start.invokeExact(n, n.byteSize(), c, c.byteSize(), a, (long) OUT.size());
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	public static void stop(long script) {
		try {
			stop.invokeExact(script);
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	public static void pause(long script, boolean paused) {
		try {
			pause.invokeExact(script, paused ? 1 : 0);
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	/** Runs what is due after a tick or in a frame, for at most about {@code budgetMicros}. */
	public static int pump(boolean frame, long budgetMicros) {
		try {
			return (int) pump.invokeExact(frame ? 1 : 0, budgetMicros);
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	/** Ends an asynchronous call with a value, or with an error when it is a {@link Throwable}. */
	public static void resolve(long call, Object value) {
		OUT.clear().value(value);
		try {
			resolve.invokeExact(call, lend(OUT), (long) OUT.size());
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	public static boolean wants(String type) {
		try (Arena arena = Arena.ofConfined()) {
			MemorySegment n = bytes(arena, type);
			return (int) wants.invokeExact(n, n.byteSize()) != 0;
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	/** An event for one script, or for all when {@code script} is 0. */
	public static void event(long script, String type, Object value) {
		try (Arena arena = Arena.ofConfined()) {
			MemorySegment n = bytes(arena, type);
			OUT.clear().value(value);
			event.invokeExact(script, n, n.byteSize(), lend(OUT), (long) OUT.size());
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	/**
	 * The type errors of a TypeScript script in a folder, one after another as {@code line:column message}; empty when
	 * there are none, and null when it could not be checked. {@code args} is the type of its options, or empty when it is
	 * not known. For any thread but the client's, as it takes longer than a frame has.
	 */
	public static String check(Path dir, String name, String code, String args) {
		if (check == null) return null;
		try (Arena arena = Arena.ofConfined()) {
			MemorySegment d = bytes(arena, dir.toAbsolutePath().toString());
			MemorySegment n = bytes(arena, name);
			MemorySegment c = bytes(arena, code);
			MemorySegment a = bytes(arena, args);
			MemorySegment size = arena.allocate(JAVA_LONG);
			MemorySegment errors = (MemorySegment) check.invokeExact(d, d.byteSize(), n, n.byteSize(), c, c.byteSize(), a, a.byteSize(), size);
			if (errors.address() == 0) return null;
			long length = size.get(JAVA_LONG, 0);
			String text = new String(errors.reinterpret(length).toArray(JAVA_BYTE), StandardCharsets.UTF_8);
			drop.invokeExact(errors, length);
			return text;
		} catch (Throwable t) {
			throw broken(t);
		}
	}

	private static IllegalStateException broken(Throwable t) {
		return new IllegalStateException("the native engine failed", t);
	}

	// ---------- from the engine: nothing may be thrown across ----------

	private static ByteBuffer view(MemorySegment at, long size) {
		return at.reinterpret(size).asByteBuffer().order(ByteOrder.LITTLE_ENDIAN);
	}

	private static long onCall(long script, int function, long call, MemorySegment args, long size) {
		Object value;
		try {
			ByteBuffer in = view(args, size);
			int n = in.getInt();
			Object[] items = new Object[n];
			for (int i = 0; i < n; i++) items[i] = Wire.read(in);
			value = host.call(script, function, call, java.util.Arrays.asList(items));
		} catch (Throwable t) {
			value = t;
		}
		if (value == PENDING) return -1;
		try {
			RESULT.clear().value(value);
		} catch (Throwable t) {
			RESULT.clear().error(t);
		}
		return answer(RESULT.array(), RESULT.size());
	}

	private static long answer(byte[] bytes, int n) {
		if (result.byteSize() < n) result = Arena.ofAuto().allocate(Math.max(65536L, n * 2L));
		MemorySegment.copy(bytes, 0, result, JAVA_BYTE, 0, n);
		return n;
	}

	private static long onText(long script, long object) {
		String text;
		try {
			text = host.text(script, object);
		} catch (Throwable t) {
			text = t.toString();
		}
		byte[] utf8 = text.getBytes(StandardCharsets.UTF_8);
		return answer(utf8, utf8.length);
	}

	private static MemorySegment onResult() {
		return result;
	}

	private static void onCancel(long call) {
		try {
			host.cancel(call);
		} catch (Throwable t) {
			complain(t);
		}
	}

	private static void onLog(long script, int level, MemorySegment text, long size) {
		try {
			host.log(script, level, new String(text.reinterpret(size).toArray(ValueLayout.JAVA_BYTE), StandardCharsets.UTF_8));
		} catch (Throwable t) {
			complain(t);
		}
	}

	private static void onExit(long script, int ok, MemorySegment value, long size) {
		try {
			host.exit(script, ok != 0, Wire.read(view(value, size)));
		} catch (Throwable t) {
			complain(t);
		}
	}

	private static void complain(Throwable t) {
		dev.psychomode.Psychomode.LOG.error("a callback of the script engine failed", t);
	}
}
