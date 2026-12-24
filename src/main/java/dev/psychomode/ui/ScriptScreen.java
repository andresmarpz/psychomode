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
	private static final int[] LEVELS = {0xFFDDDDDD, Overlay.YELLOW, Overlay.RED};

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
		layout.addTitleHeader(Component.literal(Overlay.cut(font, file.name(), width - 20)), font);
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
		if (!file.description().isEmpty()) text(out, file.description(), Overlay.GREY);
		if (file.internals()) text(out, Component.translatable("psychomode.internals.help").getString(), Overlay.ORANGE);
		logged = last();
		// Above the options, or whoever comes to see why it failed has to look for it below them.
		if (logged != null) {
			if (logged.state() == Run.State.FAILED) text(out, ScriptsScreen.state(logged), Overlay.RED);
			else out.add(new Row(logged));
		}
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
		lines = 0;
		if (logged != null) {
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
		private final List<FormattedCharSequence> text;
		private final int color;
		private final AbstractWidget widget;
		private Run run;

		/** The state of a run, as it is at any moment. */
		Row(Run run) {
			this(FormattedCharSequence.EMPTY, Overlay.GREY);
			this.run = run;
		}

		Row(FormattedCharSequence text, int color) {
			this.text = List.of(text);
			this.color = color;
			this.widget = null;
		}

		Row(String label, AbstractWidget widget) {
			int room = rows.getRowWidth() - widget.getWidth() - 16;
			this.text = Overlay.wrap(font, label, room, 2).stream().map(l -> Language.getInstance().getVisualOrder(FormattedText.of(l))).toList();
			if (font.split(FormattedText.of(label), room).size() > 2) widget.setTooltip(Tooltip.create(Component.literal(label)));
			this.color = Overlay.WHITE;
			this.widget = widget;
		}

		@Override
		public void extractContent(GuiGraphicsExtractor g, boolean hovered) {
			if (run != null) g.text(font, Overlay.cut(font, ScriptsScreen.state(run), getContentWidth() - 4), getContentX() + 2, getContentYMiddle() - 4, Overlay.color(run));
			for (int i = 0; i < text.size(); i++) g.text(font, text.get(i), getContentX() + 2, getContentYMiddle() + 1 - 5 * text.size() + 10 * i, color);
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
