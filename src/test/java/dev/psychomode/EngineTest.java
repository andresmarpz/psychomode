package dev.psychomode;

import dev.psychomode.engine.Engine;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/** The engine as the mod loads it, from the resources and through Java, with a stand-in for the game. */
class EngineTest {
	private static final Path RESOURCES = Path.of("src/main/resources/psychomode");
	/** What scripts logged, and how they ended. */
	private static final List<String> SAID = new ArrayList<>();
	/** The last call of never. */
	private static long asked;
	/** Not deleted: Windows holds on to the library until the tests are over. */
	@TempDir(cleanup = org.junit.jupiter.api.io.CleanupMode.NEVER)
	private static Path dir;

	@BeforeAll
	static void load() throws Exception {
		Files.createDirectories(dir.resolve("test"));
		Files.writeString(dir.resolve("api.d.ts"), Files.readString(RESOURCES.resolve("api.d.ts")) + "\n" + Files.readString(Path.of("src/dev/resources/psychomode.d.ts")));
		for (Path p : scripts(RESOURCES.resolve("scripts"))) Files.copy(p, dir.resolve(p.getFileName()), StandardCopyOption.REPLACE_EXISTING);
		for (Path p : scripts(Path.of("dev/tests/scripts"))) Files.copy(p, dir.resolve("test").resolve(p.getFileName()), StandardCopyOption.REPLACE_EXISTING);
		Files.createDirectories(dir.resolve("native"));
		Files.writeString(dir.resolve("native/0123456789abcdef-" + dev.psychomode.engine.Natives.ENGINE), "of an older version");
		Engine.load(new Engine.Host() {
			@Override
			public Object call(long script, int function, long call, List<Object> args) {
				if (function == 0) return args.getFirst();
				asked = call;
				return Engine.PENDING;
			}

			@Override
			public void cancel(long call) {
				SAID.add("cancelled");
			}

			@Override
			public void log(long script, int level, String text) {
				SAID.add(text);
			}

			@Override
			public void exit(long script, boolean ok, Object value) {
				SAID.add((ok ? "done " : "failed ") + value);
			}

			@Override
			public String text(long script, long object) {
				return "object " + object;
			}
		}, "s same\na never\n", dir, dir.resolve("native"));
	}

	private static List<Path> scripts(Path folder) throws IOException {
		try (Stream<Path> all = Files.list(folder)) {
			return all.filter(p -> p.toString().endsWith(".ts") && !p.toString().endsWith(".d.ts")).sorted().toList();
		}
	}

	private static List<String> run(String code) {
		SAID.clear();
		Engine.start("test.ts", code, Map.of("n", 2));
		for (int i = 0; i < 200 && SAID.stream().noneMatch(s -> s.startsWith("done ") || s.startsWith("failed ")); i++) Engine.pump(false, 4000);
		return List.copyOf(SAID);
	}

	@Test
	void anOlderEngineIsNotKept() throws IOException {
		try (Stream<Path> all = Files.list(dir.resolve("native"))) {
			assertEquals(1, all.count());
		}
	}

	@Test
	void runsAScript() {
		assertEquals(List.of("hallo ü", "done 42.0"), run("console.log(same('hallo ü'))\nawait tick()\nreturn 40 + args.n"));
		assertTrue(run("await tick()\nnull.x").getLast().startsWith("failed "));
	}

	/** Or the script would wait for ever, with the character. */
	@Test
	void anAnswerThatCantBeSentIsAnError() {
		SAID.clear();
		Engine.start("test.ts", "let said = ''\ntry { await never() } catch (e) { said = e.message }\nsaid", Map.of());
		Engine.pump(false, 4000);
		assertEquals(List.of(), SAID);
		try {
			Engine.resolve(asked, List.of(new Object() {
				@Override
				public String toString() {
					throw new IllegalStateException("no text");
				}
			}));
		} catch (RuntimeException e) {
			// What counts is what the script gets.
		}
		for (int i = 0; i < 20; i++) Engine.pump(false, 4000);
		assertEquals(List.of("done no text"), SAID);
	}
	@Test
	void whatComesWithTheModHasNoTypeErrors() throws IOException {
		List<Path> all = new ArrayList<>(scripts(dir));
		all.addAll(scripts(dir.resolve("test")));
		assertTrue(all.size() > 10);
		for (Path p : all) assertEquals("", Engine.check(dir, dir.relativize(p).toString().replace('\\', '/'), Files.readString(p), ""), p.toString());
		for (Path p : scripts(Path.of("dev/tests"))) assertEquals("", Engine.check(dir, "agent.ts", Files.readString(p), ""), p.toString());
		assertNotEquals("", Engine.check(dir, "agent.ts", "player.poss()", ""));
	}
}
