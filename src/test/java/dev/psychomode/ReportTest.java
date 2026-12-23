package dev.psychomode;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.psychomode.agent.Report;
import dev.psychomode.script.Run;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ReportTest {
	private static JsonObject done() {
		return JsonParser.parseString("{\"script\":\"wall\",\"name\":\"Wall\",\"state\":\"done\",\"seconds\":5.0,\"log\":[],\"questions\":[]}").getAsJsonObject();
	}

	@Test
	void saysInWordsWhatTheDataHas() {
		JsonObject r = JsonParser.parseString("""
			{"script":"gather","name":"Gather","state":"running","seconds":5.2,"status":"3 of 8","progress":0.375,"doing":"mine","waiting":"It waits.",
			"log":[{"level":"info","text":"a"},{"level":"warning","text":"b"},{"level":"error","text":"c"},{"level":"info","text":"d","news":true}],
			"questions":[{"id":4,"seconds":20,"text":"Where to?","data":{"x":1}}]}""").getAsJsonObject();
		assertEquals("""
			Gather: running after 5.2 s · 3 of 8 · 38 %
			now: mine
			It waits.
			a
			warning: b
			error: c
			news: d
			open question 4, for 20 s more: Where to? {"x":1}""", Report.text(r));
	}

	@Test
	void valuesOfScriptsAreJson() {
		Map<String, Object> value = new HashMap<>();
		value.put("none", null);
		assertEquals("{\"none\":null}", Report.tree(value).toString());
		assertEquals("[1,1.5,\"NaN\",\"-Infinity\",null,\"<x>\",true]", Report.tree(Arrays.asList(1.0, 1.5, Double.NaN, Double.NEGATIVE_INFINITY, null, "<x>", true)).toString());
	}

	@Test
	void tellsOfAValueThatIsLost() {
		JsonObject lost = done(), nothing = done(), given = done();
		Report.result(lost, null, true);
		Report.result(nothing, null, false);
		Report.result(given, 5.0, true);
		assertTrue(Report.text(lost).contains("inside a block"));
		assertEquals("Wall: done after 5.0 s", Report.text(nothing));
		assertEquals("Wall: done after 5.0 s\nresult: 5", Report.text(given));
	}

	@Test
	void keepsTheNewestLinesAndNoHugeResult() {
		List<Run.Line> lines = new ArrayList<>();
		for (int i = 0; i < 100; i++) lines.add(new Run.Line(i, 0, i + "x".repeat(1000), Run.News.NO));
		JsonObject r = done();
		Report.log(r, lines);
		Report.result(r, "y".repeat(200_000), false);
		JsonArray log = r.getAsJsonArray("log");
		assertEquals(100, log.size() + r.get("skipped").getAsInt());
		assertTrue(log.get(log.size() - 1).getAsJsonObject().get("text").getAsString().startsWith("99x"));
		assertTrue(r.toString().length() < 20_000);
		assertFalse(r.has("result"));
		assertTrue(r.get("note").getAsString().contains("200002 characters"));
	}

	/** The proxy gives the file to agents as it is, so the shape of a script's report is in it for each tool. */
	@Test
	void eachToolHasTheSameShape() throws Exception {
		Map<String, JsonElement> shapes = new HashMap<>();
		for (JsonElement t : JsonParser.parseString(Files.readString(Path.of("src/main/resources/psychomode/agent-tools.json"))).getAsJsonObject().getAsJsonArray("tools")) {
			JsonObject tool = t.getAsJsonObject();
			if (tool.has("outputSchema")) shapes.put(tool.get("name").getAsString(), tool.get("outputSchema"));
		}
		assertEquals(java.util.Set.of("run", "status", "answer", "send"), shapes.keySet());
		assertEquals(shapes.get("run"), shapes.get("answer"));
		assertEquals(shapes.get("run"), shapes.get("send"));
		assertEquals(shapes.get("run"), shapes.get("status").getAsJsonObject().getAsJsonObject("properties").getAsJsonObject("scripts").get("items"));
	}
}
