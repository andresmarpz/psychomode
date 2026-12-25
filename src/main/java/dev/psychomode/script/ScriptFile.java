package dev.psychomode.script;

import dev.psychomode.engine.ScriptError;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the comment at the top of a script says about it:
 * <pre>
 * // @name Tree farmer
 * // @description Cuts trees and replants them.
 * // @param radius number 16 How far it looks for trees
 * // @param tool choice(axe|hand) axe
 * // @background        keeps running while the player has the controls
 * // @library           only for other scripts to import
 * // @internals         uses {@code java}, which the player has to allow
 * </pre>
 */
public record ScriptFile(String file, String name, String description, boolean background, boolean library, boolean internals, List<Param> params) {
	/** @param choices the values of a choice; empty for the other types: text, number and boolean */
	public record Param(String name, String type, List<String> choices, Object value, String help) {}

	private static final Pattern TAG = Pattern.compile("^\\s*(?://|\\*|/\\*\\*?)\\s*@(\\w+)\\s*(.*?)\\s*(?:\\*/)?$");
	private static final Pattern PARAM = Pattern.compile("^(\\w+)\\s+(number|boolean|text|choice\\(([^)]*)\\))\\s*(?:\"([^\"]*)\"|(\\S+))?\\s*(.*)$");

	/** The code in a file, however an editor has saved it: one that can't be read would be missing, and nobody knew why. */
	public static String read(Path file) throws IOException {
		byte[] bytes = Files.readAllBytes(file);
		int first = bytes.length < 2 ? 0 : (bytes[0] & 0xFF) << 8 | bytes[1] & 0xFF;
		if (first == 0xFFFE) return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
		if (first == 0xFEFF) return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE);
		try {
			String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
			return text.startsWith("\uFEFF") ? text.substring(1) : text;
		} catch (CharacterCodingException e) {
			Charset old = Charset.forName(System.getProperty("native.encoding", "windows-1252"), StandardCharsets.UTF_8);
			return new String(bytes, old.equals(StandardCharsets.UTF_8) ? Charset.forName("windows-1252") : old);
		}
	}

	public static ScriptFile parse(String file, String code) {
		String name = null, description = "";
		boolean background = false, library = false, internals = false;
		List<Param> params = new ArrayList<>();
		for (String line : code.lines().limit(80).toList()) {
			String t = line.strip();
			if (t.isEmpty() || t.equals("*/")) continue;
			if (!t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*")) break;
			Matcher m = TAG.matcher(line);
			if (!m.matches()) continue;
			String rest = m.group(2);
			switch (m.group(1)) {
				case "name" -> name = rest;
				case "description" -> description = rest;
				case "background" -> background = true;
				case "library" -> library = true;
				case "internals" -> internals = true;
				case "param" -> {
					Matcher p = PARAM.matcher(rest);
					if (p.matches()) params.add(param(p));
				}
				default -> {}
			}
		}
		return new ScriptFile(file, name == null || name.isEmpty() ? title(file) : name, description, background, library, internals, List.copyOf(params));
	}

	private static Param param(Matcher m) {
		String type = m.group(2);
		List<String> choices = type.startsWith("choice") ? List.of(m.group(3).split("\\|")) : List.of();
		String text = m.group(4) != null ? m.group(4) : m.group(5) != null ? m.group(5) : "";
		return new Param(m.group(1), choices.isEmpty() ? type : "choice", choices, value(choices.isEmpty() ? type : "choice", choices, text), m.group(6));
	}

	/** A value of a type from its text, or its closest legal one. */
	static Object value(String type, List<String> choices, String text) {
		return switch (type) {
			case "number" -> {
				try {
					yield Double.parseDouble(text);
				} catch (NumberFormatException e) {
					yield 0.0;
				}
			}
			case "boolean" -> text.equals("true");
			case "choice" -> choices.contains(text) ? text : choices.getFirst();
			default -> text;
		};
	}

	/** {@code tree-farmer.ts} is "Tree farmer". */
	static String title(String file) {
		String s = id(file).replaceAll(".*/", "").replace('-', ' ').replace('_', ' ');
		return s.isEmpty() ? file : Character.toUpperCase(s.charAt(0)) + s.substring(1);
	}

	/** What the script is called in commands and by other scripts: its file without the ending. */
	public String id() {
		return id(file);
	}

	public static String id(String file) {
		return file.replaceAll("\\.[tj]s$", "");
	}

	/** How it is run: {@code gather(block="*_log", count=32)}, with the options as they are when left out. */
	public String usage() {
		List<String> all = new ArrayList<>();
		for (Param p : params) all.add(p.name + "=" + (p.value instanceof String s ? "\"" + s + "\"" : p.value instanceof Double d && d == Math.rint(d) ? String.valueOf(d.longValue()) : p.value) + (p.choices.isEmpty() ? "" : " of " + String.join("|", p.choices)));
		return id() + (all.isEmpty() ? "" : "(" + String.join(", ", all) + ")");
	}

	private static final Pattern EXPORT = Pattern.compile("(?m)(^/\\*\\*(?:[^*]|\\*(?!/))*\\*/\\n)?^export (?:(?:async )?function .*(?= \\{$)|(?:const|type|interface) .*)");

	/** What a library offers: the comments and first lines of what it exports. */
	public static String exports(String code) {
		StringBuilder out = new StringBuilder();
		Matcher m = EXPORT.matcher(code.replace("\r\n", "\n"));
		while (m.find()) out.append(m.group()).append("\n\n");
		return out.toString();
	}

	/** The TypeScript type of what the script finds in {@code args}, or empty when it names no options. */
	public String types(Map<String, Object> given) {
		if (params.isEmpty()) return "";
		StringBuilder out = new StringBuilder("{ ");
		for (Param p : params) {
			String type = switch (p.type) {
				case "text" -> "string";
				case "choice" -> String.join(" | ", p.choices.stream().map(ScriptFile::quoted).toList());
				default -> p.type;
			};
			out.append(quoted(p.name)).append(": ").append(type).append("; ");
		}
		if (given != null) for (String name : given.keySet()) if (params.stream().noneMatch(p -> p.name.equals(name))) out.append(quoted(name)).append(": any; ");
		return out.append('}').toString();
	}

	private static String quoted(String s) {
		return new com.google.gson.JsonPrimitive(s).toString();
	}

	/** New values for some of the options, or an error that says what is wrong with them. */
	Map<String, Object> some(Map<?, ?> given) {
		Map<String, Object> out = new LinkedHashMap<>();
		given.forEach((name, v) -> {
			Param p = params.stream().filter(o -> o.name.equals(name)).findFirst().orElseThrow(() -> new ScriptError("TypeError", "there is no option " + name + " in " + usage()));
			boolean good = switch (p.type) {
				case "number" -> v instanceof Number;
				case "boolean" -> v instanceof Boolean;
				case "choice" -> p.choices.contains(v);
				default -> v instanceof String;
			};
			if (!good) throw new ScriptError("TypeError", name + " must be " + (p.choices.isEmpty() ? "a " + p.type : "one of " + String.join(", ", p.choices)) + ", not " + v);
			out.put(p.name, v);
		});
		return out;
	}

	/** The options a run gets: the defaults, then what was saved, then what the caller says. */
	public Map<String, Object> args(Map<String, Object> saved, Map<String, Object> given) {
		Map<String, Object> out = new LinkedHashMap<>();
		for (Param p : params) {
			Object s = saved == null ? null : saved.get(p.name);
			out.put(p.name, s == null ? p.value : p.type.equals("number") || p.type.equals("boolean") || p.type.equals("choice") ? value(p.type, p.choices, s.toString()) : s.toString());
		}
		if (given != null) out.putAll(given);
		return out;
	}
}
