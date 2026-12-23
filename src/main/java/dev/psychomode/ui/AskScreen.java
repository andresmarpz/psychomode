package dev.psychomode.ui;

import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.MultiLineTextWidget;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.layouts.FrameLayout;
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
		layout.addChild(new StringWidget(title, font));
		layout.addChild(new MultiLineTextWidget(question, font).setMaxWidth(Math.min(320, width - 50)).setMaxRows(15).setCentered(true));
		boolean few = choices.size() <= 2;
		LinearLayout buttons = layout.addChild((few ? LinearLayout.horizontal() : LinearLayout.vertical()).spacing(4));
		for (String c : choices) {
			buttons.addChild(Button.builder(Component.literal(c), b -> {
				minecraft.gui.setScreen(null);
				answer.accept(c);
			}).width(few ? 120 : 200).build());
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
