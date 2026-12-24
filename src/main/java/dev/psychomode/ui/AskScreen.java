package dev.psychomode.ui;

import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.MultiLineTextWidget;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.layouts.FrameLayout;
import net.minecraft.client.gui.layouts.GridLayout;
import net.minecraft.client.gui.layouts.LinearLayout;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.List;
import java.util.function.Consumer;

/** A question a script asks the player. */
public final class AskScreen extends Screen {
	private final LinearLayout layout = LinearLayout.vertical().spacing(8);
	private final Component question;
	private final List<String> choices;
	private final Consumer<String> answer;

	/** @param answer gets the choice, or null when the player closes the question */
	public AskScreen(String script, String question, List<String> choices, Consumer<String> answer) {
		super(Component.literal(script));
		this.question = Component.literal(question);
		this.choices = choices;
		this.answer = answer;
	}

	@Override
	protected void init() {
		layout.defaultCellSetting().alignHorizontallyCenter();
		layout.addChild(new StringWidget(Component.literal(Overlay.cut(font, title.getString(), width - 20)), font));
		// Every answer has to be on the screen, and as much of the question as there is room for beside them.
		int room = height - 45, columns = choices.size() == 2 || choices.size() * 24 > room / 2 ? 2 : 1;
		int wide = Math.min(320, width - 50), most = Math.clamp((room - (choices.size() + columns - 1) / columns * 24) / 9, 1, 15);
		MultiLineTextWidget text = layout.addChild(new MultiLineTextWidget(question, font).setMaxWidth(wide).setMaxRows(most).setCentered(true));
		if (font.split(question, wide).size() > most) text.setTooltip(Tooltip.create(question));
		GridLayout.RowHelper buttons = layout.addChild(new GridLayout().spacing(4)).createRowHelper(columns);
		for (String c : choices) {
			buttons.addChild(Button.builder(Component.literal(c), b -> {
				minecraft.gui.setScreen(null);
				answer.accept(c);
			}).width(choices.size() == 2 ? 120 : columns == 2 ? 150 : 200).build());
		}
		layout.visitWidgets(this::addRenderableWidget);
		repositionElements();
	}

	@Override
	protected void repositionElements() {
		layout.arrangeElements();
		FrameLayout.centerInRectangle(layout, getRectangle());
	}

	@Override
	public void onClose() {
		super.onClose();
		answer.accept(null);
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}
}
