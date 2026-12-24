package dev.psychomode.ui;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.agent.Bridge;
import dev.psychomode.agent.Wake;
import net.minecraft.ChatFormatting;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.layouts.GridLayout;
import net.minecraft.client.gui.layouts.HeaderAndFooterLayout;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.controls.KeyBindsScreen;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntConsumer;

final class SettingsScreen extends Screen {
	private static final int W = 150;

	private final Screen parent;
	private final HeaderAndFooterLayout layout = new HeaderAndFooterLayout(this);
	private final Config config = Config.get();
	private final Map<KeyMapping, Button> keys = new LinkedHashMap<>();

	SettingsScreen(Screen parent) {
		super(Component.translatable("psychomode.settings.title").append(" " + Psychomode.version()));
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
		rows.addChild(CycleButton.onOffBuilder(config.overlay).withTooltip(on -> help("overlay")).create(0, 0, W, 20, text("overlay"), (b, on) -> config.overlay = on));
		rows.addChild(CycleButton.<Config.Corner>builder(c -> text("corner." + c.name().toLowerCase()), config.corner).withValues(Config.Corner.values())
			.create(0, 0, W, 20, text("corner"), (b, c) -> config.corner = c));
		rows.addChild(new Slider("camera", 4, 40, Math.round(config.cameraSpeed), v -> config.cameraSpeed = v));
		rows.addChild(new Slider("places", 1, 20, config.placesPerSecond, v -> config.placesPerSecond = v));
		// What everyone needs comes first, and what is only for agents last.
		for (KeyMapping key : List.of(Psychomode.menuKey(), Psychomode.handKey())) {
			keys.put(key, rows.addChild(Button.builder(Component.empty(), b -> minecraft.gui.setScreen(new KeyBindsScreen(this, minecraft.options))).width(W).build()));
		}
		rows.addChild(CycleButton.onOffBuilder(config.takeover).withTooltip(on -> help("takeover")).create(0, 0, W, 20, text("takeover"), (b, on) -> config.takeover = on));
		rows.addChild(CycleButton.onOffBuilder(config.internals).withTooltip(on -> help("internals")).create(0, 0, W, 20, text("internals"), (b, on) -> {
			config.internals = false;
			if (on) minecraft.gui.setScreen(new ConfirmScreen(yes -> {
				config.internals = yes;
				minecraft.gui.setScreen(new SettingsScreen(parent));
			}, text("internals.confirm"), text("internals.warning"), text("internals.allow"), CommonComponents.GUI_CANCEL));
		}));
		rows.addChild(CycleButton.onOffBuilder(config.agents).withTooltip(on -> help("agents")).create(0, 0, W, 20, text("agents"), (b, on) -> {
			config.agents = on;
			if (on) Bridge.start();
			else Bridge.stop();
		}));
		rows.addChild(CycleButton.onOffBuilder(config.wake).withTooltip(on -> help("wake")).create(0, 0, W, 20, text("wake"), (b, on) -> {
			config.wake = on;
			if (!on) Wake.GAME.clear();
		}));
		Button copy = Button.builder(text("copy"), b -> {
			minecraft.keyboardHandler.setClipboard(Bridge.setup());
			b.setMessage(text("copied"));
		}).width(W).tooltip(help("copy")).build();
		rows.addChild(copy);
		showKeys();
		layout.addToFooter(Button.builder(CommonComponents.GUI_DONE, b -> onClose()).width(200).build());
		layout.visitWidgets(this::addRenderableWidget);
		repositionElements();
	}

	/** Back from Minecraft's key binds they may be others. */
	@Override
	public void added() {
		super.added();
		showKeys();
	}

	/** A key that does something else too looks as it does in Minecraft's key binds. */
	private void showKeys() {
		keys.forEach((key, button) -> {
			List<String> others = KeyClash.of(key);
			Component name = key.getTranslatedKeyMessage();
			if (!others.isEmpty()) name = Component.literal("[ ").append(name.copy().withStyle(ChatFormatting.WHITE)).append(" ]").withStyle(ChatFormatting.YELLOW);
			button.setMessage(CommonComponents.optionNameValue(text(key == Psychomode.handKey() ? "hand" : "menu"), name));
			button.setTooltip(others.isEmpty() ? help("keys") : Tooltip.create(Component.translatable("controls.keybinds.duplicateKeybinds", String.join("\n", others))));
		});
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
