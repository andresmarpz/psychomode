import dev.psychomode.engine.Engine;
import dev.psychomode.engine.Natives;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Whether the finished jar works on the system this runs on, without the game: its engine is found, runs a script and
 * checks types, and its program for agents answers. {@code java -cp psychomode.jar .github/JarCheck.java}
 */
public class JarCheck {
	public static void main(String[] args) throws Exception {
		Path dir = Files.createTempDirectory("psychomode");
		List<String> said = new ArrayList<>();
		Engine.load(new Engine.Host() {
			@Override
			public Object call(long script, int function, long call, List<Object> given) {
				return given.getFirst();
			}

			@Override
			public void cancel(long call) {}

			@Override
			public void log(long script, int level, String text) {
				said.add(text);
			}

			@Override
			public void exit(long script, boolean ok, Object value) {
				said.add(ok + " " + value);
			}

			@Override
			public String text(long script, long object) {
				return "";
			}
		}, "s same\n", dir, dir.resolve("native"));
		Engine.start("a.ts", "console.log(same('hallo ü'))\nawait tick()\nreturn 40 + args.n", Map.of("n", 2));
		for (int i = 0; i < 200 && said.size() < 2; i++) Engine.pump(false, 4000);
		expect(said.equals(List.of("hallo ü", "true 42.0")), "the engine runs a script: " + said);

		Files.writeString(dir.resolve("api.d.ts"), resource("api.d.ts"));
		String errors = Engine.check(dir, "a.ts", "player.pos()\nplayer.poss()", "");
		expect(errors != null && errors.startsWith("2:8 ") && errors.lines().count() == 1, "it checks types: " + errors);

		Path proxy = dir.resolve(Natives.PROXY);
		Files.write(proxy, Natives.read(Natives.PROXY));
		proxy.toFile().setExecutable(true);
		Files.writeString(dir.resolve("agent-tools.json"), resource("agent-tools.json"));
		Process agent = new ProcessBuilder(proxy.toString()).redirectError(ProcessBuilder.Redirect.INHERIT).start();
		try (var to = agent.getOutputStream()) {
			to.write("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}\n".getBytes(StandardCharsets.UTF_8));
		}
		String answer = new String(agent.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
		expect(agent.waitFor(10, TimeUnit.SECONDS) && agent.exitValue() == 0 && answer.contains("screenshot"), "the program for agents answers");
		System.out.println("ALL OK on " + Natives.PLATFORM);
		System.exit(0);
	}

	private static String resource(String name) throws Exception {
		try (var in = Engine.class.getResourceAsStream("/psychomode/" + name)) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
	}

	private static void expect(boolean good, String what) {
		System.out.println((good ? "ok   " : "FAIL ") + what);
		if (!good) System.exit(1);
	}
}
