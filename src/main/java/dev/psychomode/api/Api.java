package dev.psychomode.api;

import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import net.minecraft.client.Minecraft;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.function.UnaryOperator;

/** The functions of the game that scripts can call. What they do is documented in {@code psychomode/api.d.ts}. */
public final class Api {
	public interface Body {
		Object run(Args a);
	}

	record Function(String path, boolean async, Body body) {}

	private static final List<Function> FUNCTIONS = new ArrayList<>();
	/** Calls that go on elsewhere, and what to do when nobody waits for one any more. */
	private static final Map<Long, Runnable> WORKING = new HashMap<>();
	private static final ExecutorService WORKERS = Executors.newFixedThreadPool(2, r -> {
		Thread t = new Thread(r, "Psychomode worker");
		t.setDaemon(true);
		t.setPriority(Thread.NORM_PRIORITY - 1);
		return t;
	});

	static {
		PlayerApi.register();
		ItemsApi.register();
		WorldApi.register();
		SchematicApi.register();
		UiApi.register();
		AgentApi.register();
		Internals.register();
	}

	private Api() {}

	/** A function that answers at once. */
	static void now(String path, Body body) {
		add(new Function(path, false, body));
	}

	/** A function that is awaited; its body gives the answer or {@link Engine#PENDING}. */
	static void later(String path, Body body) {
		add(new Function(path, true, body));
	}

	static void add(Function f) {
		FUNCTIONS.add(f);
	}

	/** The functions as the engine wants to know them. */
	public static String table() {
		StringBuilder s = new StringBuilder();
		for (Function f : FUNCTIONS) s.append(f.async ? "a " : "s ").append(f.path).append('\n');
		return s.toString();
	}

	public static List<String> paths() {
		return FUNCTIONS.stream().map(Function::path).toList();
	}

	public static Object call(int function, Run run, long call, List<Object> args) {
		Function f = FUNCTIONS.get(function);
		return f.body.run(new Args(f.path, run, call, args));
	}

	/** Computes on another thread; {@code then} finishes on the client thread. */
	static Object work(Args a, Callable<Object> job, UnaryOperator<Object> then) {
		return work(a, null, job, then);
	}

	/** Computes on the thread of an executor, or on one of its own when that is null. */
	static Object work(Args a, Executor on, Callable<Object> job, UnaryOperator<Object> then) {
		Consumer<Object> finish = finish(a, then);
		(on == null ? WORKERS : on).execute(() -> {
			Object out;
			try {
				out = job.call();
			} catch (Throwable t) {
				out = t;
			}
			finish.accept(out);
		});
		return Engine.PENDING;
	}

	/** Takes the answer of a call, or its error, on any thread. It is dropped when nobody waits any more. */
	static Consumer<Object> finish(Args a, UnaryOperator<Object> then) {
		return finish(a, then, () -> {});
	}

	/** The same; {@code cancel} is run when nobody waits any more. */
	static Consumer<Object> finish(Args a, UnaryOperator<Object> then, Runnable cancel) {
		WORKING.put(a.call(), cancel);
		return result -> Minecraft.getInstance().execute(() -> {
			if (WORKING.remove(a.call()) == null) return;
			Object value = result;
			if (!(value instanceof Throwable)) {
				try {
					value = then.apply(value);
				} catch (RuntimeException e) {
					value = e;
				}
			}
			if (value instanceof Throwable t && !(t instanceof ScriptError)) dev.psychomode.Psychomode.LOG.error("{} failed", a.function(), t);
			Engine.resolve(a.call(), value);
		});
	}

	/** Before the scripts go on in a tick. */
	public static void tick() {
		WorldApi.tick();
	}

	public static void cancel(long call) {
		Runnable cancel = WORKING.remove(call);
		if (cancel != null) cancel.run();
		UiApi.cancel(call);
		AgentApi.questions().cancel(call);
	}
}
