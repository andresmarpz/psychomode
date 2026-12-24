package dev.psychomode;

import com.mojang.blaze3d.platform.InputConstants;
import dev.psychomode.act.Body;
import dev.psychomode.agent.Progress;
import dev.psychomode.agent.Bridge;
import dev.psychomode.api.AgentApi;
import dev.psychomode.api.Api;
import dev.psychomode.api.ByHand;
import dev.psychomode.api.Events;
import dev.psychomode.api.Plugins;
import dev.psychomode.api.UiApi;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import dev.psychomode.script.Scripts;
import dev.psychomode.ui.KeyClash;
import dev.psychomode.ui.Overlay;
import dev.psychomode.ui.ScriptsScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.toasts.SystemToast;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.file.Path;
import java.util.List;

/** Where the game drives the mod: once a tick, once a frame, and when worlds come and go. */
public final class Psychomode implements ClientModInitializer {
	public static final Logger LOG = LoggerFactory.getLogger("Psychomode");

	/** Longest work of all scripts together after a tick and in a frame, in microseconds. */
	private static final long TICK_BUDGET = 4000;
	private static final long FRAME_BUDGET = 1000;

	private static Scripts scripts;
	private static Body body;
	private static KeyMapping menuKey;
	private static KeyMapping handKey;
	private static long lastFrame;
	/** Ticks until the autostart scripts begin, or -1. */
	private static int starting = -1;

	public static Scripts scripts() {
		return scripts;
	}

	public static Body body() {
		return body;
	}

	public static Path dir() {
		return FabricLoader.getInstance().getGameDir().resolve("psychomode");
	}

	/** Such as 0.1.0-alpha.1+26.4.1: its own version, and that of the game it was built for. */
	public static String version() {
		return FabricLoader.getInstance().getModContainer("psychomode").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");
	}

	public static KeyMapping menuKey() {
		return menuKey;
	}

	public static KeyMapping handKey() {
		return handKey;
	}

	@Override
	public void onInitializeClient() {
		KeyMapping.Category category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("psychomode", "keys"));
		menuKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.psychomode.menu", InputConstants.KEY_J, category));
		handKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.psychomode.hand", InputConstants.KEY_H, category));
		Overlay.register();
		Commands.register();
		Events.register();
		ByHand.register();
		ClientLifecycleEvents.CLIENT_STARTED.register(client -> {
			Plugins.load();
			scripts = new Scripts(dir().resolve("scripts").toAbsolutePath().normalize());
			Bundled.install(scripts.dir());
			scripts.load(dir().resolve("native").toAbsolutePath());
			body = new Body();
			if (Config.get().agents) Bridge.start();
		});
		ClientLifecycleEvents.CLIENT_STOPPING.register(client -> {
			// Each for itself, or an error in one keeps the memory from being written.
			if (body != null) Safely.run("stopping the scripts", scripts::stopAll);
			Safely.run("writing the memory", UiApi::close);
			Safely.run("stopping the server for agents", Bridge::stop);
		});
		ClientPlayConnectionEvents.JOIN.register((handler, sender, client) -> {
			starting = 20;
			Safely.begin();
			Safely.run("reading the memory", UiApi::join);
		});
		ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> client.execute(() -> {
			starting = -1;
			if (body != null) Safely.run("stopping the scripts", scripts::stopAll);
			Safely.run("writing the memory", UiApi::close);
			ByHand.leave();
		}));
		ClientTickEvents.START_CLIENT_TICK.register(Psychomode::beforeTick);
		ClientTickEvents.END_CLIENT_TICK.register(Psychomode::afterTick);
		// Also in a menu or without a world: scripts end there too, and some news only becomes due with time.
		ClientTickEvents.END_CLIENT_TICK.register(client -> Safely.run("answering agents", Bridge::look));
	}

	private static boolean still(Minecraft mc) {
		return body == null || mc.player == null || mc.level == null || mc.isPaused();
	}

	private static void beforeTick(Minecraft mc) {
		if (still(mc)) return;
		while (menuKey.consumeClick()) mc.gui.setScreen(new ScriptsScreen(null));
		while (handKey.consumeClick()) {
			if (scripts.paused()) {
				scripts.resume();
			} else if (!scripts.alive().isEmpty()) {
				takeOver();
			}
		}
		if (body.holder() != null && Config.get().takeover && mc.gui.screen() == null && body.keys.playerMoves()) takeOver();
		if (body.active() && mc.gui.screen() == null) {
			// After a menu the game ignores a held attack button until it is let go; no finger is on it here.
			mc.missTime = 0;
		}
		drive("moving the character", body::tick);
	}

	/** What scripts play with. When it goes wrong nobody knows what it left behind, so no script goes on after it. */
	private static void drive(String what, Runnable work) {
		if (Safely.run(what, work)) return;
		boolean any = !scripts.alive().isEmpty();
		if (any) Safely.run("stopping the scripts", scripts::stopAll);
		// Keys are let go in the next tick else, and that may fail too: the character would walk on.
		Safely.run("letting go of the keys", body.keys::release);
		if (!any) return;
		toast("Psychomode", Component.translatable("psychomode.broken").getString());
	}

	private static void takeOver() {
		if (scripts.paused()) return;
		scripts.takeOver();
		Minecraft.getInstance().gui.hud.setOverlayMessage(Component.translatable("psychomode.taken", handKey.getTranslatedKeyMessage()), false);
	}

	private static void afterTick(Minecraft mc) {
		if (still(mc)) return;
		// Not behind "Loading terrain", where nobody reads a message and there is no ground yet.
		if (starting >= 0 && mc.gui.screen() == null && --starting < 0) {
			Safely.run("telling of the panel", Psychomode::tellPanel);
			Safely.run("telling of keys", () -> List.of(menuKey, handKey).forEach(Psychomode::tellClash));
			Safely.run("telling of the memory", UiApi::tellMemory);
			for (String name : Config.get().autostart) {
				Safely.run("starting " + name, () -> {
					try {
						scripts.start(name, null);
					} catch (ScriptError e) {
						toast(name, e.getMessage());
					}
				});
			}
		}
		Safely.run("noting a chest", () -> ByHand.tick(mc.player));
		Safely.run("keeping the memory", UiApi::tick);
		if (scripts.alive().isEmpty()) return;
		drive("ending questions", () -> AgentApi.questions().tick(System.currentTimeMillis()));
		Safely.run("watching the player", () -> Events.tick(mc.player));
		Safely.run("watching for stuck scripts", Progress::tick);
		drive("waiting for the server", Api::tick);
		turn(false);
	}

	private static long turns;

	/** How often scripts have gone on, to see whether they have since then. */
	public static long turns() {
		return turns;
	}

	/** Scripts go on, after a tick or else in a frame. */
	private static void turn(boolean frame) {
		drive("running scripts", () -> Engine.pump(frame, frame ? FRAME_BUDGET : TICK_BUDGET));
		turns++;
		Soon.turned();
		Safely.run("answering agents", Bridge::look);
	}

	/** For what an agent started or sent, when the next frame may be far. It has the time that a frame gives. */
	static void between() {
		if (!still(Minecraft.getInstance()) && !scripts.alive().isEmpty()) turn(true);
	}

	/** Says once, and never again, which key opens the panel: nothing else in the game does. */
	private static void tellPanel() {
		if (Config.get().knowsPanel() || menuKey.isUnbound()) return;
		Config.get().greeted = true;
		Config.get().save();
		toast(Component.translatable("psychomode.hello", menuKey.getTranslatedKeyMessage()).getString(), Component.translatable("psychomode.hello.text").getString());
	}

	/** Says once that a key does something else too; again only when it is another key or another thing. */
	private static void tellClash(KeyMapping key) {
		String others = String.join(", ", KeyClash.of(key)), now = key.saveString() + " " + others;
		if (others.isEmpty() || now.equals(Config.get().clashes.get(key.getName()))) return;
		Config.get().clashes.put(key.getName(), now);
		Config.get().save();
		toast(Component.translatable("psychomode.clash", key.getTranslatedKeyMessage()).getString(),
			Component.translatable("psychomode.clash.text", Component.translatable(key.getName()), others).getString());
	}

	/** Once a frame, where the mouse turns the player. */
	public static void frame() {
		Minecraft mc = Minecraft.getInstance();
		long now = System.nanoTime();
		double dt = (now - lastFrame) / 1e9;
		lastFrame = now;
		LocalPlayer p = mc.player;
		if (still(mc)) return;
		if (!scripts.alive().isEmpty()) turn(true);
		if (mc.player != p || p == null) return;
		drive("turning the view", () -> body.frame(p, mc.getDeltaTracker().getGameTimeDeltaPartialTick(true), dt));
		Safely.run("drawing marks", () -> UiApi.draw(p));
	}

	/** Forgets what a script that ended has left behind. */
	public static void forget(Run run) {
		UiApi.forget(run);
		AgentApi.questions().forget(run);
	}

	private static final SystemToast.SystemToastId TOAST = new SystemToast.SystemToastId();

	public static void toast(String title, String text) {
		SystemToast.add(Minecraft.getInstance().gui.toastManager(), TOAST, Component.literal(title), text == null || text.isEmpty() ? null : Component.literal(text));
	}
}
