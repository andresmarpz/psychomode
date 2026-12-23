package dev.psychomode.ui;

import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.script.Run;
import dev.psychomode.script.ScriptFile;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.ContainerObjectSelectionList;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.layouts.HeaderAndFooterLayout;
import net.minecraft.client.gui.layouts.LinearLayout;
import net.minecraft.client.gui.narration.NarratableEntry;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FormattedText;
import net.minecraft.locale.Language;
import net.minecraft.util.FormattedCharSequence;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/** One script: its options and what it has logged. */
final class ScriptScreen extends Screen {
	private static final int GREY = 0xFFAAAAAA;
	/** Room for what an option means; the rest is in the tooltip of its widget. */
	private static final int LABEL = 220;
	private static final int[] LEVELS = {0xFFDDDDDD, 0xFFFFFF55, 0xFFFF5555};

	private final Screen parent;
	private final ScriptFile file;
	private final HeaderAndFooterLayout layout = new HeaderAndFooterLayout(this);
	private Rows rows;
	private Button run;
	private Run logged;
	private long lines;

	ScriptScreen(Screen parent, ScriptFile file) {
		super(Component.literal(file.name()));
		this.parent = parent;
		this.file = file;
	}

	@Override
	protected void init() {
		layout.addTitleHeader(title, font);
		rows = layout.addToContents(new Rows());
		LinearLayout footer = layout.addToFooter(LinearLayout.horizontal().spacing(6));
		run = footer.addChild(Button.builder(ScriptsScreen.toggleText(last()), b -> ScriptsScreen.toggle(file)).width(100).build());
		footer.addChild(Button.builder(Component.translatable("psychomode.edit"), b -> Editor.open(Psychomode.scripts().dir().resolve(file.file()))).width(100).build());
		footer.addChild(Button.builder(CommonComponents.GUI_BACK, b -> onClose()).width(100).build());
		layout.visitWidgets(this::addRenderableWidget);
		repositionElements();
		fill();
	}

	@Override
	protected void repositionElements() {
		layout.arrangeElements();
		if (rows != null) rows.updateSize(width, layout);
	}

	private Run last() {
		return Psychomode.scripts().last(file.id());
	}

	private void fill() {
		List<Row> out = new ArrayList<>();
		if (!file.description().isEmpty()) text(out, file.description(), GREY);
		if (file.internals()) text(out, Component.translatable("psychomode.internals.help").getString(), 0xFFFFAA00);
		Map<String, Object> saved = Config.get().params.get(file.id());
		Map<String, Object> values = file.args(saved, null);
		for (ScriptFile.Param p : file.params()) {
			AbstractWidget widget = widget(p, values.get(p.name()), v -> {
				Config.get().params.computeIfAbsent(file.id(), k -> new LinkedHashMap<>()).put(p.name(), v);
				Config.get().save();
			});
			out.add(new Row(p.help().isEmpty() ? p.name() : p.help(), widget));
		}
		out.add(new Row(Component.translatable("psychomode.autostart").getString(), CycleButton.onOffBuilder(Config.get().autostart.contains(file.id())).displayOnlyValue()
			.create(0, 0, 100, 20, Component.translatable("psychomode.autostart"), (b, on) -> {
				if (on) Config.get().autostart.add(file.id());
				else Config.get().autostart.remove(file.id());
				Config.get().save();
			})));
		logged = last();
		lines = 0;
		if (logged != null) {
			out.add(new Row(logged));
			for (Run.Line l : logged.log(0)) {
				text(out, l.text(), LEVELS[l.level()]);
				lines = l.number();
			}
		}
		double scroll = rows.scrollAmount();
		boolean end = scroll >= rows.maxScrollAmount() - 4 && scroll > 0;
		rows.replaceEntries(out);
		rows.setScrollAmount(end ? rows.maxScrollAmount() : scroll);
	}

	private void text(List<Row> out, String text, int color) {
		for (FormattedCharSequence line : font.split(FormattedText.of(text), rows.getRowWidth() - 8)) out.add(new Row(line, color));
	}

	private AbstractWidget widget(ScriptFile.Param p, Object value, Consumer<Object> set) {
		Component name = Component.literal(p.name());
		return switch (p.type()) {
			case "boolean" -> CycleButton.onOffBuilder((Boolean) value).displayOnlyValue().create(0, 0, 100, 20, name, (b, v) -> set.accept(v));
			case "choice" -> CycleButton.<String>builder(Component::literal, value.toString()).withValues(p.choices()).displayOnlyValue().create(0, 0, 100, 20, name, (b, v) -> set.accept(v));
			default -> {
				EditBox box = new EditBox(font, 0, 0, 100, 18, name);
				box.setMaxLength(256);
				boolean number = p.type().equals("number");
				box.setValue(value instanceof Double d && d == Math.rint(d) ? String.valueOf(d.longValue()) : value.toString());
				box.setResponder(text -> {
					boolean good = !number || text.matches("-?\\d+(\\.\\d+)?");
					box.setTextColor(good ? EditBox.DEFAULT_TEXT_COLOR : LEVELS[2]);
					if (good) set.accept(number ? (Object) Double.parseDouble(text) : text);
				});
				yield box;
			}
		};
	}

	@Override
	public void tick() {
		Run last = last();
		run.setMessage(ScriptsScreen.toggleText(last));
		// While somebody types, the rows stay as they are.
		boolean typing = rows.getFocused() != null && rows.getFocused().widget instanceof EditBox;
		if (!typing && (last != logged || last != null && !last.log(lines).isEmpty())) fill();
	}

	@Override
	public void onClose() {
		minecraft.gui.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}

	private final class Rows extends ContainerObjectSelectionList<Row> {
		Rows() {
			super(Minecraft.getInstance(), ScriptScreen.this.width, layout.getContentHeight(), layout.getHeaderHeight(), 24);
		}

		@Override
		public int getRowWidth() {
			return Math.min(340, width - 40);
		}

		@Override
		public void replaceEntries(java.util.Collection<Row> rows) {
			clearEntries();
			for (Row r : rows) addEntry(r, r.widget == null ? 14 : 24);
		}
	}

	/** An option with its widget, or a line of text. */
	private final class Row extends ContainerObjectSelectionList.Entry<Row> {
		private final FormattedCharSequence text;
		private final int color;
		private final AbstractWidget widget;
		private Run run;

		/** The state of a run, as it is at any moment. */
		Row(Run run) {
			this(FormattedCharSequence.EMPTY, GREY);
			this.run = run;
		}

		Row(FormattedCharSequence text, int color) {
			this.text = text;
			this.color = color;
			this.widget = null;
		}

		Row(String label, AbstractWidget widget) {
			boolean fits = font.width(label) <= LABEL;
			this.text = Language.getInstance().getVisualOrder(FormattedText.of(fits ? label : font.plainSubstrByWidth(label, LABEL - font.width("…")) + "…"));
			if (!fits) widget.setTooltip(Tooltip.create(Component.literal(label)));
			this.color = 0xFFFFFFFF;
			this.widget = widget;
		}

		@Override
		public void extractContent(GuiGraphicsExtractor g, boolean hovered) {
			if (run != null) g.text(font, font.plainSubstrByWidth(ScriptsScreen.state(run), getContentWidth() - 4), getContentX() + 2, getContentYMiddle() - 4, Overlay.color(run));
			g.text(font, text, getContentX() + 2, getContentYMiddle() - 4, color);
			if (widget == null) return;
			widget.setPosition(getContentRight() - widget.getWidth(), getContentYMiddle() - widget.getHeight() / 2);
			widget.extractRenderState(g);
		}

		@Override
		public List<? extends GuiEventListener> children() {
			return widget == null ? List.of() : List.of(widget);
		}

		@Override
		public List<? extends NarratableEntry> narratables() {
			return widget == null ? List.of() : List.of(widget);
		}
	}
}
