package dev.psychomode.agent;

import dev.psychomode.script.ScriptFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What the tool {@code docs} gives. The libraries that come with the mod are for its own scripts and no agent needs them
 * to write one, so what they export is told only to who searches. Knows nothing of the game, so that it can be tested.
 */
public final class Docs {
	private Docs() {}

	/**
	 * @param libraries the code of each library, by file
	 * @param bundled those that are as they came with the mod
	 * @param search only the parts with this word, or null for all
	 */
	public static String of(String api, Map<String, String> libraries, Set<String> bundled, String search) {
		boolean all = search == null || search.isBlank();
		StringBuilder out = new StringBuilder(api);
		List<String> left = new ArrayList<>();
		libraries.forEach((file, code) -> {
			if (!bundled.contains(file)) out.append("\n// ---------- import { ... } from './").append(file).append("' ----------\n\n").append(ScriptFile.exports(code));
			else if (all) left.add(file);
			// A part that is found alone has to say where it is from.
			else for (String part : ScriptFile.exports(code).split("\n\n")) if (!part.isBlank()) out.append("\n\n// import { ... } from './").append(file).append("'\n").append(part);
		});
		if (!left.isEmpty()) out.append("\n// ").append(String.join(", ", left)).append(": for the scripts that come with the mod, and may change with each version. docs with search finds\n// what they export, docs with script gives one.\n");
		if (all) return out.toString();
		StringBuilder found = new StringBuilder();
		String word = search.toLowerCase();
		for (String part : out.toString().split("\n\n")) if (part.toLowerCase().contains(word)) found.append(part).append("\n\n");
		return found.isEmpty() ? "Nothing about \"" + search + "\". Call docs without search for everything." : found.toString();
	}
}
