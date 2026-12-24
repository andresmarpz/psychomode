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
import net.minecraft.network.chat.FormattedText;
import net.minecraft.resources.Identifier;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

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
		if (blocked(r)) return YELLOW;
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
		List<String> paused = !Psychomode.scripts().paused() ? List.of()
			: wrap(font, Component.translatable("psychomode.overlay.paused", Psychomode.handKey().getTranslatedKeyMessage(), Psychomode.menuKey().getTranslatedKeyMessage()).getString(), WIDTH - PAD * 2, 3);
		int above = paused.isEmpty() ? 0 : LINE * paused.size() + PAD * 2 - 1, height = paused.isEmpty() ? 0 : above + GAP;
		for (Run r : shown) height += height(font, r) + GAP;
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
		if (!paused.isEmpty()) {
			g.fill(x, y, x + WIDTH, y + above, head);
			for (int i = 0; i < paused.size(); i++) g.text(font, paused.get(i), x + PAD, y + PAD + LINE * i, YELLOW);
			y += above + GAP;
		}
		for (Run r : shown) {
			int h = height(font, r);
			g.fill(x, y, x + WIDTH, y + h, back);
			g.fill(x, y, x + 1, y + h, color(r));
			String time = time(r);
			int room = WIDTH - PAD * 2 - 2 - font.width(time) - 4;
			g.text(font, cut(font, r.name, room), x + PAD + 1, y + PAD, WHITE);
			g.text(font, time, x + WIDTH - PAD - font.width(time), y + PAD, GREY);
			List<String> lines = lines(font, r);
			for (int i = 0; i < lines.size(); i++) g.text(font, lines.get(i), x + PAD + 1, y + PAD + LINE * (i + 1), r.state() == Run.State.FAILED ? RED : GREY);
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

	/** The text in so many lines at most; what does not fit is cut. */
	static List<String> wrap(Font font, String text, int width, int most) {
		List<String> out = new ArrayList<>(font.splitIgnoringLanguage(FormattedText.of(text), width).stream().map(l -> l.getString(text.length())).toList());
		if (out.size() <= most) return out;
		String rest = String.join(" ", out.subList(most - 1, out.size()));
		return Stream.concat(out.stream().limit(most - 1), Stream.of(cut(font, rest, width))).toList();
	}

	/** Whether it stands still because a screen is open, such as the panel it was started from. */
	static boolean blocked(Run r) {
		return r.alive() && Psychomode.body().blocked() && Psychomode.body().holder() == r.root();
	}

	/** Why it failed, without the name of the error, which only its log needs. */
	static String reason(Run r) {
		return r.error == null ? "" : r.failure().getMessage();
	}

	/** Below its name; why it failed is worth more than one line. */
	private static List<String> lines(Font font, Run r) {
		String line = line(r);
		return line.isEmpty() ? List.of() : wrap(font, line, WIDTH - PAD * 2 - 1, r.state() == Run.State.FAILED ? 3 : 1);
	}

	/** What it does, or how it ended. */
	private static String line(Run r) {
		if (blocked(r)) return Component.translatable("psychomode.state.blocked").getString();
		for (var q : AgentApi.questions().open()) if (q.run() == r) return Component.translatable("psychomode.state.asks", q.text()).getString();
		return switch (r.state()) {
			case FAILED -> reason(r);
			case WAITING -> Component.translatable("psychomode.state.waiting").getString();
			case DONE -> Component.translatable("psychomode.state.done").getString() + (r.status.isEmpty() ? "" : " · " + r.status);
			default -> r.status;
		};
	}

	private static int height(Font font, Run r) {
		return PAD * 2 - 1 + LINE * (1 + lines(font, r).size()) + (r.alive() && r.progress >= 0 ? 2 : 0);
	}
}
