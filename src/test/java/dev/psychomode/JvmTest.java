package dev.psychomode;

import dev.psychomode.engine.ScriptError;
import dev.psychomode.jvm.Handles;
import dev.psychomode.jvm.Members;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.Predicate;

import static org.junit.jupiter.api.Assertions.*;

/** What scripts can do with objects of Java, without the script. */
class JvmTest {
	@SuppressWarnings("unused")
	private static class Base {
		private int hidden = 7;

		String who() {
			return "base";
		}
	}

	@SuppressWarnings("unused")
	private static final class Thing extends Base {
		static int made;
		static final long BIG = Long.MAX_VALUE;
		private String name;
		int[] numbers = {1, 2, 3};
		TimeUnit unit = TimeUnit.DAYS;

		Thing(String name) {
			this.name = name;
			made++;
		}

		String name() {
			return "I am " + name;
		}

		@Override
		String who() {
			return "thing";
		}

		String pick(int n) {
			return "int";
		}

		String pick(double n) {
			return "double";
		}

		String pick(String s) {
			return "text";
		}

		String either(CharSequence a, Object b) {
			return "first";
		}

		String either(Object a, CharSequence b) {
			return "second";
		}

		String all(String first, int... rest) {
			return first + rest.length;
		}

		TimeUnit unit(TimeUnit u) {
			return u;
		}

		int size(List<String> l) {
			return l.size();
		}

		long same(long l) {
			return l;
		}

		void fail() {
			throw new IllegalStateException("broken");
		}

		boolean asks(Predicate<String> p) {
			return p.test("hello");
		}
	}

	private interface Hear {
		void hear(String text);
	}

	private interface Topic<T> {
		void register(T listener);
	}

	private static final class Loud<X> implements Topic<X> {
		X last;

		@Override
		public void register(X listener) {
			last = listener;
		}
	}

	@SuppressWarnings("unused")
	private static final class Topics {
		static final Loud<Hear> LOUD = new Loud<>();
		static final Topic<Hear> TOPIC = LOUD;
	}

	private final List<List<?>> calls = new ArrayList<>();
	private final Handles handles = new Handles((f, args) -> calls.add(List.of(f, args)));
	private final Thing thing = new Thing("one");

	private Object call(Object on, String method, Object... args) {
		try {
			return Members.of(on).call(on, null, method, handles.take(java.util.Arrays.asList(args)));
		} catch (RuntimeException e) {
			throw e;
		} catch (Throwable t) {
			throw new AssertionError(t);
		}
	}

	private static String error(Runnable r) {
		return assertThrows(ScriptError.class, r::run).getMessage();
	}

	@Test
	void reachesPrivateAndInheritedMembers() {
		assertEquals(7, Members.of(thing).get(thing, "hidden"));
		assertEquals("thing", call(thing, "who"));
		assertTrue(Members.of(thing).method("name"));
		assertEquals("one", Members.of(thing).get(thing, "name"), "the field, though there is a method");
		Members.of(thing).set(thing, "name", "two");
		assertEquals("I am two", call(thing, "name"));
		assertEquals(3, Members.of(thing.numbers).get(thing.numbers, "length"));
	}

	@Test
	void reachesClasses() {
		var type = new Members.Type(Thing.class);
		int before = Thing.made;
		assertInstanceOf(Thing.class, call(type, "new", "x"));
		assertEquals(before + 1, Members.of(type).get(type, "made"));
		assertEquals(Thing.class, Members.of(type).get(type, "class"));
		assertEquals(new Members.Type(Map.Entry.class), Members.of(new Members.Type(Map.class)).get(new Members.Type(Map.class), "Entry"));
		assertTrue(error(() -> Members.of(type).method("who")).contains("static"));
	}

	@Test
	void choosesTheOverload() {
		assertEquals("int", call(thing, "pick", 1.0));
		assertEquals("double", call(thing, "pick", 1.5));
		assertEquals("text", call(thing, "pick", "1"));
		assertEquals("double", call(thing, "pick(double)", 1.0));
		assertTrue(error(() -> call(thing, "either", "a", "b")).contains("choose with"));
		assertEquals("second", call(thing, "either(Object, CharSequence)", "a", "b"));
		assertEquals("a0", call(thing, "all", "a"));
		assertEquals("a2", call(thing, "all", "a", 1.0, 2.0));
		assertEquals("a2", call(thing, "all", "a", List.of(1.0, 2.0)));
		assertTrue(error(() -> call(thing, "pick", true)).contains("String pick(int)"));
	}

	@Test
	void convertsValues() {
		assertEquals(TimeUnit.HOURS, call(thing, "unit", "hours"));
		assertEquals(2, call(thing, "size", List.of("a", "b")));
		assertTrue(error(() -> call(thing, "unit", "years")).contains("no unit"));
		assertTrue(error(() -> Members.of(thing).set(thing, "numbers", "x")).contains("int[]"));
	}

	@Test
	void keepsWhatJavaScriptWouldRound() {
		Object big = handles.give(Thing.BIG);
		assertInstanceOf(Map.class, big);
		assertEquals(Thing.BIG, call(thing, "same", big));
		assertEquals(5L, handles.give(5L));
	}

	@Test
	void anObjectKeepsItsNumberUntilItIsLetGo() {
		Object one = handles.give(thing);
		assertEquals(one, handles.give(thing));
		int mark = handles.last();
		Map<?, ?> other = (Map<?, ?>) handles.give(new Object()), kept = (Map<?, ?>) handles.give(new Object());
		assertArrayEquals(new int[] {(int) other.get("$java")}, handles.releaseAfter(mark, List.of((int) kept.get("$java"))));
		assertSame(thing, handles.object(((Map<?, ?>) one).get("$java")));
		assertTrue(error(() -> handles.object(other.get("$java"))).contains("let go"));
	}

	@Test
	void hiddenClassesOfJavaAreReachedByTheirInterfaces() {
		assertEquals("b", call(List.of("a", "b"), "get", 1.0));
		assertEquals(2, call(Map.of(1, 2), "get", 1.0));
	}

	@Test
	void listsAnything() {
		assertEquals(List.of(1, 2, 3), handles.list(thing.numbers));
		assertEquals(List.of(List.of("a", 1)), handles.list(Map.of("a", 1)));
		assertEquals(List.of("x"), handles.list(List.of("x").stream()));
		handles.setIndex(thing.numbers, 0, 9.0);
		assertEquals(9, handles.index(thing.numbers, 0));
		assertNull(handles.index(thing.numbers, 3));
	}

	@Test
	void functionsAreCalledBackAndAnswerWithWhatWasFixed() {
		Object function = Map.of("$function", 3.0);
		assertEquals(false, call(thing, "asks", function));
		assertEquals(List.of(3, List.of("hello")), calls.getFirst());
		Object yes = handles.give(handles.callback(Predicate.class, function, true));
		assertEquals(true, call(thing, "asks", yes));
		assertTrue(error(() -> handles.callback(Predicate.class, function, "x")).contains("must return boolean"));
		assertTrue(error(() -> handles.callback(Thing.class, function, null)).contains("no interface"));
		@SuppressWarnings("unchecked")
		Consumer<String> listener = (Consumer<String>) handles.callback(Consumer.class, function, null);
		handles.close();
		listener.accept("late");
		assertEquals(2, calls.size(), "nothing is called after the end");
	}

	/** Fabric's events are of a class that knows its listeners only as T. */
	@Test
	void aFunctionBecomesWhatTheEventWants() throws Throwable {
		Object topics = ((Map<?, ?>) handles.type(Topics.class)).get("$java");
		Object topic = ((Map<?, ?>) handles.get(topics, "TOPIC")).get("$java");
		handles.call(topic, "register", List.of(Map.of("$function", 5.0)));
		Topics.LOUD.last.hear("news");
		assertEquals(List.of(List.of(5, List.of("news"))), calls);
		Object nobodyKnows = ((Map<?, ?>) handles.give(new Loud<Hear>())).get("$java");
		assertTrue(assertThrows(ScriptError.class, () -> handles.call(nobodyKnows, "register", List.of(Map.of("$function", 5.0)))).getMessage().contains("java.callback"));
	}

	@Test
	void errorsHelp() {
		assertTrue(error(() -> Members.of(thing).method("nam")).contains("it has name"));
		assertThrows(IllegalStateException.class, () -> call(thing, "fail"));
		assertTrue(Members.describe(Thing.class, null).contains("String pick(int)"));
		assertTrue(Members.describe(Thing.class, "hid").contains("int hidden"));
	}
}
