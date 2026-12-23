package dev.psychomode.dev;

import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** What a test game would give to the computer it runs on is kept in files of the folder {@code outside} instead. */
public final class Outside {
	private Outside() {}

	private static Path file(String name) {
		return FabricLoader.getInstance().getGameDir().resolve("outside").resolve(name + ".txt");
	}

	public static void keep(String name, String text) {
		try {
			Files.createDirectories(file(name).getParent());
			Files.writeString(file(name), text);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	public static String kept(String name) {
		try {
			return Files.exists(file(name)) ? Files.readString(file(name)) : "";
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
