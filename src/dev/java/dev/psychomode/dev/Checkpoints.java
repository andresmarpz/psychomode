package dev.psychomode.dev;

import dev.psychomode.Psychomode;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;

/** Copies of the test world, with what scripts remember, to start a test from without a new start of the game. */
final class Checkpoints {
	private Checkpoints() {}

	private static String loading;

	private static Path dir() {
		return Minecraft.getInstance().gameDirectory.toPath().resolve("checkpoints");
	}

	private static Path store() {
		return Psychomode.dir().resolve("store");
	}

	/** Tells the launcher how it went. */
	private static void say(String what) {
		try {
			Files.createDirectories(dir());
			Files.writeString(dir().resolve("last.txt"), what);
		} catch (IOException e) {
			Psychomode.LOG.error("could not say {}", what, e);
		}
	}

	static void save(String name) {
		var server = Minecraft.getInstance().getSingleplayerServer();
		if (server == null) return;
		Path world = server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT).normalize();
		// On the server's thread nothing changes the files meanwhile.
		server.execute(() -> {
			try {
				server.saveEverything(true, true, true);
				Path to = dir().resolve(name);
				delete(to);
				copy(world, to.resolve("world"));
				if (Files.isDirectory(store())) copy(store(), to.resolve("store"));
				say("saved " + name);
			} catch (IOException | RuntimeException e) {
				Psychomode.LOG.error("checkpoint", e);
				say("failed " + e);
			}
		});
	}

	/** Leaves the world, puts the saved one in its place and enters that. */
	static void load(String name, String world) {
		Path from = dir().resolve(name);
		if (!Files.isDirectory(from.resolve("world"))) {
			say("failed there is no checkpoint " + name);
			return;
		}
		Minecraft mc = Minecraft.getInstance();
		mc.schedule(() -> {
			try {
				mc.disconnectFromWorld(Component.literal("checkpoint"));
				Path to = mc.getLevelSource().getBaseDir().resolve(world);
				delete(to);
				copy(from.resolve("world"), to);
				delete(store());
				if (Files.isDirectory(from.resolve("store"))) copy(from.resolve("store"), store());
				loading = name;
				DevWorld.open(mc, world, false);
			} catch (IOException | RuntimeException e) {
				Psychomode.LOG.error("checkpoint", e);
				say("failed " + e);
			}
		});
	}

	static void tick(Minecraft mc) {
		if (loading == null || mc.player == null || mc.level == null || mc.gui.screen() != null || !mc.level.hasChunkAt(mc.player.blockPosition())) return;
		say("loaded " + loading);
		loading = null;
	}

	private static void copy(Path from, Path to) throws IOException {
		Files.walkFileTree(from, new SimpleFileVisitor<>() {
			@Override
			public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes a) throws IOException {
				Files.createDirectories(to.resolve(from.relativize(dir).toString()));
				return FileVisitResult.CONTINUE;
			}

			@Override
			public FileVisitResult visitFile(Path file, BasicFileAttributes a) throws IOException {
				// The running game holds this one.
				if (!file.getFileName().toString().equals("session.lock")) Files.copy(file, to.resolve(from.relativize(file).toString()), StandardCopyOption.REPLACE_EXISTING);
				return FileVisitResult.CONTINUE;
			}
		});
	}

	private static void delete(Path dir) throws IOException {
		if (!Files.exists(dir)) return;
		Files.walkFileTree(dir, new SimpleFileVisitor<>() {
			@Override
			public FileVisitResult visitFile(Path file, BasicFileAttributes a) throws IOException {
				Files.delete(file);
				return FileVisitResult.CONTINUE;
			}

			@Override
			public FileVisitResult postVisitDirectory(Path d, IOException e) throws IOException {
				Files.delete(d);
				return FileVisitResult.CONTINUE;
			}
		});
	}
}