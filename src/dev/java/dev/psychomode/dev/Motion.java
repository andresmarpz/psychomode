package dev.psychomode.dev;

import com.mojang.blaze3d.platform.NativeImage;
import dev.psychomode.Psychomode;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.monster.Enemy;
import net.minecraft.world.phys.Vec3;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Records what a watcher sees of the character in each frame: where it looks and stands, which keys are down, and where
 * the nearest monster is from its eyes. dev/tests/scripts/motion.ts makes figures of it. Off until a script asks.
 */
public final class Motion {
	private Motion() {}

	/** Half an hour at 60 frames a second is more than any job here takes. */
	private static final int MOST = 1 << 25;
	private static StringBuilder rows;
	private static long begun;
	private static long now;
	private static int tick;
	private static Path film;
	private static long filmed;
	/** Writing a picture takes longer than a frame has. */
	private static final ExecutorService WRITER = Executors.newFixedThreadPool(3, r -> {
		Thread t = new Thread(r, "psychomode film");
		t.setDaemon(true);
		return t;
	});

	/** The picture that was drawn last. */
	private static void picture(Minecraft mc) {
		long ms = (now - begun) / 1_000_000;
		if (film == null || ms - filmed < 32) return;
		filmed = ms;
		Path file = film.resolve(String.format(Locale.ROOT, "%07d.png", ms));
		Screenshot.takeScreenshot(mc.gameRenderer.mainRenderTarget(), 1, image -> WRITER.execute(() -> {
			try (NativeImage i = image) {
				Files.createDirectories(file.getParent());
				i.writeToFile(file);
			} catch (IOException e) {
				Psychomode.LOG.error("no picture: {}", e.getMessage());
			}
		}));
	}

	/** @param pictures where to keep pictures too, or null */
	static void start(Path pictures) {
		film = pictures;
		filmed = -1000;
		rows = new StringBuilder("ms,tick,yaw,pitch,x,y,z,keys,screen,mob,mobYaw,mobPitch,distance\n");
		begun = System.nanoTime();
		tick = 0;
	}

	/** What was recorded, as lines with commas; empty when it was not on. */
	static String stop() {
		String out = rows == null ? "" : rows.toString();
		rows = null;
		return out;
	}

	public static void tick() {
		tick++;
	}

	/** The moment for which the mod turns the head. */
	public static void begin() {
		if (rows != null) now = System.nanoTime();
	}

	public static void end() {
		Minecraft mc = Minecraft.getInstance();
		LocalPlayer p = mc.player;
		if (rows == null || p == null || rows.length() > MOST) return;
		picture(mc);
		float partial = mc.getDeltaTracker().getGameTimeDeltaPartialTick(true);
		Vec3 at = p.getPosition(partial), eye = p.getEyePosition(partial);
		KeyMapping[] all = {mc.options.keyUp, mc.options.keyDown, mc.options.keyLeft, mc.options.keyRight, mc.options.keyJump, mc.options.keyShift, mc.options.keySprint, mc.options.keyAttack, mc.options.keyUse};
		int keys = 0;
		for (int i = 0; i < all.length; i++) if (all[i].isDown()) keys |= 1 << i;
		Entity mob = null;
		double near = 8;
		for (Entity e : mc.level.entitiesForRendering()) {
			if (e instanceof Enemy && e.isAlive() && e.distanceTo(p) < near) {
				mob = e;
				near = e.distanceTo(p);
			}
		}
		double yaw = 0, pitch = 0;
		if (mob != null) {
			Vec3 to = mob.getPosition(partial).add(0, mob.getBbHeight() / 2, 0).subtract(eye);
			yaw = Math.toDegrees(Math.atan2(to.z, to.x)) - 90;
			pitch = -Math.toDegrees(Math.atan2(to.y, Math.hypot(to.x, to.z)));
		}
		rows.append(String.format(Locale.ROOT, "%.3f,%d,%.3f,%.3f,%.4f,%.4f,%.4f,%d,%d,%d,%.3f,%.3f,%.2f%n", (now - begun) / 1e6, tick, p.getYRot(), p.getXRot(),
			at.x, at.y, at.z, keys, mc.gui.screen() == null ? 0 : 1, mob == null ? -1 : mob.getId(), yaw, pitch, mob == null ? 0 : near));
	}
}
