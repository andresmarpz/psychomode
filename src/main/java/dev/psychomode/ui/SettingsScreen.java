package dev.psychomode.ui;

import dev.psychomode.Config;
import dev.psychomode.agent.Bridge;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.layouts.GridLayout;
import net.minecraft.client.gui.layouts.HeaderAndFooterLayout;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;

import java.util.function.IntConsumer;

final class SettingsScreen extends Screen {
	private static final int W = 150;

	private final Screen parent;
	private final HeaderAndFooterLayout layout = new HeaderAndFooterLayout(this);
	private final Config config = Config.get();

	SettingsScreen(Screen parent) {
		super(Component.translatable("psychomode.settings.title"));
		this.parent = parent;
	}

	private static Component text(String key) {
		return Component.translatable("psychomode.settings." + key);
	}

	private static Tooltip help(String key) {
		return Tooltip.create(text(key + ".help"));
	}

	@Override
	protected void init() {
		layout.addTitleHeader(title, font);
		GridLayout grid = layout.addToContents(new GridLayout()).spacing(8);
		GridLayout.RowHelper rows = grid.createRowHelper(2);
		rows.addChild(CycleButton.onOffBuilder(config.overlay).create(0, 0, W, 20, text("overlay"), (b, on) -> config.overlay = on));
		rows.addChild(CycleButton.<Config.Corner>builder(c -> text("corner." + c.name().toLowerCase()), config.corner).withValues(Config.Corner.values())
			.create(0, 0, W, 20, text("corner"), (b, c) -> config.corner = c));
		rows.addChild(new Slider("camera", 4, 40, Math.round(config.cameraSpeed), v -> config.cameraSpeed = v));
		rows.addChild(new Slider("places", 1, 20, config.placesPerSecond, v -> config.placesPerSecond = v));
		rows.addChild(CycleButton.onOffBuilder(config.takeover).withTooltip(on -> help("takeover")).create(0, 0, W, 20, text("takeover"), (b, on) -> config.takeover = on));
		rows.addChild(CycleButton.onOffBuilder(config.agents).withTooltip(on -> help("agents")).create(0, 0, W, 20, text("agents"), (b, on) -> {
			config.agents = on;
			if (on) Bridge.start();
			else Bridge.stop();
		}));
		rows.addChild(CycleButton.onOffBuilder(config.internals).withTooltip(on -> help("internals")).create(0, 0, W, 20, text("internals"), (b, on) -> {
			config.internals = false;
			if (on) minecraft.gui.setScreen(new ConfirmScreen(yes -> {
				config.internals = yes;
				minecraft.gui.setScreen(new SettingsScreen(parent));
			}, text("internals.confirm"), text("internals.warning"), text("internals.allow"), CommonComponents.GUI_CANCEL));
		}));
		Button copy = Button.builder(text("copy"), b -> {
			minecraft.keyboardHandler.setClipboard(Bridge.setup());
			b.setMessage(text("copied"));
		}).width(W).tooltip(help("copy")).build();
		rows.addChild(copy);
		layout.addToFooter(Button.builder(CommonComponents.GUI_DONE, b -> onClose()).width(200).build());
		layout.visitWidgets(this::addRenderableWidget);
		repositionElements();
	}

	@Override
	protected void repositionElements() {
		layout.arrangeElements();
	}

	@Override
	public void removed() {
		config.save();
	}

	@Override
	public void onClose() {
		minecraft.gui.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}

	/** A slider over whole numbers. */
	private static final class Slider extends AbstractSliderButton {
		private final String key;
		private final int min;
		private final int max;
		private final IntConsumer set;

		Slider(String key, int min, int max, int value, IntConsumer set) {
			super(0, 0, W, 20, Component.empty(), (double) (Math.clamp(value, min, max) - min) / (max - min));
			this.key = key;
			this.min = min;
			this.max = max;
			this.set = set;
			setTooltip(help(key));
			updateMessage();
		}

		private int number() {
			return (int) Math.round(min + value * (max - min));
		}

		@Override
		protected void updateMessage() {
			setMessage(CommonComponents.optionNameValue(text(key), Component.literal(String.valueOf(number()))));
		}

		@Override
		protected void applyValue() {
			set.accept(number());
		}
	}
}
