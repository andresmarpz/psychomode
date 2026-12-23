package dev.psychomode;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import com.google.gson.JsonSerializer;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Map;
import java.util.TreeMap;

/** The values of scripts as JSON: for agents, and in files. */
public final class Json {
	private Json() {}

	/** A script's numbers are all doubles; whole ones are written as such, and what JSON has no number for as text. */
	private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().serializeNulls().registerTypeAdapter(Double.class, (JsonSerializer<Double>) (d, type, c) ->
		!Double.isFinite(d) ? new JsonPrimitive(d.toString()) : d == Math.rint(d) && Math.abs(d) < 1e15 ? new JsonPrimitive(d.longValue()) : new JsonPrimitive(d)).create();

	public static String text(Object value) {
		return GSON.toJson(value);
	}

	public static JsonElement tree(Object value) {
		return GSON.toJsonTree(value);
	}

	/** As a script gets it: maps, lists, doubles, texts and booleans. */
	public static Object value(JsonElement json) {
		return GSON.fromJson(json, Object.class);
	}

	/** What is in a file; nothing when there is none, or a damaged one. */
	@SuppressWarnings("unchecked")
	public static Map<String, Object> read(Path file) {
		try {
			if (Files.exists(file)) return new TreeMap<>((Map<String, Object>) GSON.fromJson(Files.readString(file), Map.class));
		} catch (IOException | RuntimeException e) {
			Psychomode.LOG.warn("{} can't be read", file.getFileName(), e);
		}
		return new TreeMap<>();
	}

	/** Writes a file as a whole or not at all. */
	public static void save(Path file, Object value) throws IOException {
		Path part = file.resolveSibling(file.getFileName() + ".part");
		Files.createDirectories(file.getParent());
		Files.writeString(part, text(value));
		Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
	}

	/** A name as a part of a file's name; different names have different ones. */
	public static String file(String name) {
		return name.replaceAll("[^\\w\\-]", "_") + "_" + Integer.toHexString(name.hashCode()) + ".json";
	}
}
