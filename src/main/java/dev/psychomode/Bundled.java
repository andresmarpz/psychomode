package dev.psychomode;

import dev.psychomode.agent.Tools;
import dev.psychomode.api.Plugins;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** The scripts and documentation that come in the jar. An update replaces only what the player has not changed. */
public final class Bundled {
	private Bundled() {}

	public static String text(String name) {
		try (InputStream in = Bundled.class.getResourceAsStream("/psychomode/" + name)) {
			if (in == null) throw new IllegalStateException("the jar has no " + name);
			return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	/** The documentation of everything a script can use, with what other mods add. */
	public static String docs() {
		return text("api.d.ts") + Plugins.types();
	}

	static void install(Path scripts) {
		try {
			Files.createDirectories(scripts);
			write(scripts.resolve("api.d.ts"), docs());
			write(scripts.resolve("tsconfig.json"), text("tsconfig.json"));
			write(Psychomode.dir().resolve("psychomode-mcp.mjs"), text("psychomode-mcp.mjs"));
			write(Psychomode.dir().resolve("agent-tools.json"), Tools.definitions().toString());
			for (String name : text("scripts/index.txt").split("\n")) if (!name.isBlank()) script(scripts, name.strip());
			Config.get().save();
		} catch (IOException e) {
			Psychomode.LOG.warn("the bundled scripts could not be written", e);
		}
	}

	private static void script(Path dir, String name) throws IOException {
		var installed = Config.get().installed;
		String code = text("scripts/" + name), before = installed.get(name);
		Path file = dir.resolve(name);
		// One that was deleted stays deleted, and one that was edited stays as it is.
		if (Files.exists(file) ? !hash(Files.readString(file)).equals(before) : before != null) return;
		write(file, code);
		installed.put(name, hash(code));
	}

	private static void write(Path file, String text) throws IOException {
		if (Files.exists(file) && Files.readString(file).equals(text)) return;
		Files.createDirectories(file.getParent());
		Files.writeString(file, text);
	}

	private static String hash(String text) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.replace("\r\n", "\n").getBytes(StandardCharsets.UTF_8)), 0, 8);
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
