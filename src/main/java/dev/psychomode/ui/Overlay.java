package dev.psychomode.ui;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.api.AgentApi;
import dev.psychomode.script.Run;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.toasts.Toast;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

import java.util.ArrayList;
import java.util.List;

/** The running scripts in a corner of the screen, in the look of the scoreboard. */
public final class Overlay {
	private Overlay() {}

	private static final int WIDTH = 140;
	private static final int PAD = 3;
	private static final int GAP = 2;
	private static final int LINE = 10;
	/** How long a script that ended is still shown. */
	private static final long AFTER = 6000;

	static final int WHITE = 0xFFFFFFFF;
	static final int GREY = 0xFFAAAAAA;
	static final int GREEN = 0xFF55FF55;
	static final int YELLOW = 0xFFFFFF55;
	static final int ORANGE = 0xFFFFAA00;
	static final int RED = 0xFFFF5555;

	public static void register() {
		HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, Identifier.fromNamespaceAndPath("psychomode", "tasks"), Overlay::draw);
	}

	static int color(Run r) {
		return switch (r.state()) {
			case RUNNING, DONE -> GREEN;
			case PAUSED, WAITING -> YELLOW;
			case STOPPED -> GREY;
			case FAILED -> RED;
		};
	}

	static String time(Run r) {
		long s = ((r.alive() ? System.currentTimeMillis() : r.ended) - r.started) / 1000;
		return s < 3600 ? "%d:%02d".formatted(s / 60, s % 60) : "%d:%02d:%02d".formatted(s / 3600, s / 60 % 60, s % 60);
	}

	private static void draw(GuiGraphicsExtractor g) {
		Minecraft mc = Minecraft.getInstance();
		LocalPlayer p = mc.player;
		if (Psychomode.scripts() == null || !Config.get().overlay || p == null || mc.gui.hud.isHidden()) return;
		long now = System.currentTimeMillis();
		List<Run> shown = new ArrayList<>();
		for (Run r : Psychomode.scripts().all()) if (r.alive() || r.state() != Run.State.STOPPED && now - r.ended < AFTER) shown.add(r);
		if (shown.isEmpty()) return;

		Font font = mc.font;
		Config.Corner corner = Config.get().corner;
		boolean right = corner == Config.Corner.TOP_RIGHT || corner == Config.Corner.BOTTOM_RIGHT;
		boolean top = corner == Config.Corner.TOP_RIGHT || corner == Config.Corner.TOP_LEFT;
		boolean paused = Psychomode.scripts().paused();
		int height = paused ? LINE + PAD * 2 - 1 + GAP : 0;
		for (Run r : shown) height += height(r) + GAP;
		int x = right ? g.guiWidth() - WIDTH - 2 : 2;
		int y = top ? 2 : g.guiHeight() - height - (right ? 2 : 42);
		// Below the icons of the effects and the messages, which are in that corner too. A new player has one there all
		// the time: Minecraft's hints how to walk and to look around.
		if (corner == Config.Corner.TOP_RIGHT) {
			boolean good = false, bad = false;
			for (var e : p.getActiveEffects()) {
				if (!e.showIcon()) continue;
				if (e.getEffect().value().isBeneficial()) good = true;
				else bad = true;
			}
			y = Math.max(y + (bad ? 52 : good ? 26 : 0), mc.gui.toastManager().occupiedSlots.length() * Toast.SLOT_HEIGHT + 2);
		}

		int back = mc.options.getBackgroundColor(0.3f), head = mc.options.getBackgroundColor(0.4f);
		if (paused) {
			g.fill(x, y, x + WIDTH, y + LINE + PAD * 2 - 1, head);
			Component text = Component.translatable("psychomode.overlay.paused", Psychomode.handKey().getTranslatedKeyMessage());
			g.text(font, font.plainSubstrByWidth(text.getString(), WIDTH - PAD * 2), x + PAD, y + PAD, YELLOW);
			y += LINE + PAD * 2 - 1 + GAP;
		}
		for (Run r : shown) {
			int h = height(r);
			g.fill(x, y, x + WIDTH, y + h, back);
			g.fill(x, y, x + 1, y + h, color(r));
			String time = time(r);
			int room = WIDTH - PAD * 2 - 2 - font.width(time) - 4;
			g.text(font, cut(font, r.name, room), x + PAD + 1, y + PAD, WHITE);
			g.text(font, time, x + WIDTH - PAD - font.width(time), y + PAD, GREY);
			String line = line(r);
			if (!line.isEmpty()) g.text(font, cut(font, line, WIDTH - PAD * 2 - 1), x + PAD + 1, y + PAD + LINE, r.state() == Run.State.FAILED ? RED : GREY);
			if (r.alive() && r.progress >= 0) {
				g.fill(x + 1, y + h - 2, x + WIDTH, y + h, 0x60000000);
				g.fill(x + 1, y + h - 2, x + 1 + (int) Math.round((WIDTH - 1) * r.progress), y + h, GREEN);
			}
			y += h + GAP;
		}
	}

	static String cut(Font font, String text, int width) {
		return font.width(text) <= width ? text : font.plainSubstrByWidth(text, width - font.width("…")) + "…";
	}

	/** The second line: what it does, or how it ended. */
	private static String line(Run r) {
		if (Psychomode.body().blocked() && Psychomode.body().holder() == r.root()) return Component.translatable("psychomode.state.blocked").getString();
		for (var q : AgentApi.questions().open()) if (q.run() == r) return Component.translatable("psychomode.state.asks", q.text()).getString();
		return switch (r.state()) {
			case FAILED -> r.error == null ? "" : r.error;
			case WAITING -> Component.translatable("psychomode.state.waiting").getString();
			case DONE -> r.status.isEmpty() ? Component.translatable("psychomode.state.done").getString() : r.status;
			default -> r.status;
		};
	}

	private static int height(Run r) {
		return PAD * 2 - 1 + LINE + (line(r).isEmpty() ? 0 : LINE) + (r.alive() && r.progress >= 0 ? 2 : 0);
	}
}
