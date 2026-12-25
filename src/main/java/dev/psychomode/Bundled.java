package dev.psychomode;

import dev.psychomode.api.Plugins;
import dev.psychomode.engine.Natives;
import dev.psychomode.script.ScriptFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;

/** The scripts and documentation that come in the jar. An update replaces only what the player has not changed. */
public final class Bundled {
	private Bundled() {}

	static String text(String name) {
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

	/** Whether a script or library is as it came with the mod. */
	public static boolean came(String file, String code) {
		return Arrays.asList(text("scripts/index.txt").split("\n")).contains(file) && text("scripts/" + file).equals(code.replace("\r\n", "\n"));
	}

	static void install(Path scripts) {
		try {
			Files.createDirectories(scripts);
			write(scripts.resolve("api.d.ts"), docs());
			write(scripts.resolve("tsconfig.json"), text("tsconfig.json"));
			write(Psychomode.dir().resolve("agent-tools.json"), text("agent-tools.json"));
			for (String name : text("scripts/index.txt").split("\n")) if (!name.isBlank()) script(scripts, name.strip());
			Config.get().save();
			program(Psychomode.dir(), Natives.PROXY);
		} catch (IOException e) {
			Psychomode.LOG.warn("not all that comes with the mod could be written", e);
		}
	}

	/** Windows holds on to a program while an agent runs it, but lets it be renamed. */
	private static void program(Path dir, String name) throws IOException {
		byte[] code = Natives.read(name);
		try (var old = Files.newDirectoryStream(dir, name + ".*.old")) {
			for (Path file : old) {
				try {
					Files.delete(file);
				} catch (IOException e) {
					Psychomode.LOG.debug("{} is still in use", file);
				}
			}
		}
		Path file = dir.resolve(name);
		if (Files.exists(file)) {
			if (Arrays.equals(Files.readAllBytes(file), code)) return;
			Files.move(file, dir.resolve(name + "." + System.currentTimeMillis() + ".old"));
		}
		Files.write(file, code);
		if (!file.toFile().setExecutable(true)) throw new IOException(file + " can't be made a program");
	}

	private static void script(Path dir, String name) throws IOException {
		var installed = Config.get().installed;
		String code = text("scripts/" + name), before = installed.get(name);
		Path file = dir.resolve(name);
		// One that was deleted stays deleted, and one that was edited stays as it is.
		String there = Files.exists(file) ? hash(ScriptFile.read(file)) : null;
		// The settings that knew of it may be lost.
		if (hash(code).equals(there)) before = there;
		if (there != null ? !there.equals(before) : before != null) return;
		write(file, code);
		installed.put(name, hash(code));
	}

	private static void write(Path file, String text) throws IOException {
		if (Files.exists(file) && Arrays.equals(Files.readAllBytes(file), text.getBytes(StandardCharsets.UTF_8))) return;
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
