package dev.psychomode.ui;

import com.mojang.blaze3d.Blaze3D;
import dev.psychomode.Psychomode;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import dev.psychomode.script.ScriptFile;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.ContainerObjectSelectionList;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.layouts.HeaderAndFooterLayout;
import net.minecraft.client.gui.layouts.LinearLayout;
import net.minecraft.client.gui.narration.NarratableEntry;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;

import java.util.List;

/** The panel: every script, what it does right now, and a button to run or stop it. */
public final class ScriptsScreen extends Screen {
	private static final Component SEARCH = Component.translatable("psychomode.search").withStyle(EditBox.SEARCH_HINT_STYLE);

	private final Screen parent;
	private final HeaderAndFooterLayout layout = new HeaderAndFooterLayout(this, 52, 33);
	private Rows rows;
	private EditBox search;
	private List<ScriptFile> shown = List.of();
	private int age;

	public ScriptsScreen(Screen parent) {
		super(Component.translatable("psychomode.title"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		LinearLayout header = layout.addToHeader(LinearLayout.vertical().spacing(6));
		header.defaultCellSetting().alignHorizontallyCenter();
		header.addChild(new StringWidget(title, font));
		String before = search == null ? "" : search.getValue();
		search = header.addChild(new EditBox(font, 0, 0, 200, 16, SEARCH));
		search.setHint(SEARCH);
		search.setValue(before);
		search.setResponder(text -> refresh(true));
		rows = layout.addToContents(new Rows());
		LinearLayout footer = layout.addToFooter(LinearLayout.horizontal().spacing(6));
		footer.addChild(Button.builder(Component.translatable("psychomode.folder"), b -> Blaze3D.openPath(Psychomode.scripts().dir())).width(100).build());
		footer.addChild(Button.builder(Component.translatable("psychomode.settings"), b -> minecraft.gui.setScreen(new SettingsScreen(this))).width(100).build());
		footer.addChild(Button.builder(CommonComponents.GUI_DONE, b -> onClose()).width(100).build());
		layout.visitWidgets(this::addRenderableWidget);
		repositionElements();
		refresh(true);
	}

	@Override
	protected void setInitialFocus() {
		// Not the search box, so the key that opened this also closes it.
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (super.keyPressed(event)) return true;
		if (search.isFocused() || !Psychomode.menuKey().matches(event)) return false;
		onClose();
		return true;
	}

	@Override
	protected void repositionElements() {
		layout.arrangeElements();
		if (rows != null) rows.updateSize(width, layout);
	}

	/** Reads the folder; new files appear while the panel is open. */
	private void refresh(boolean always) {
		String text = search.getValue().toLowerCase();
		// Without the engine there is only the reason to show.
		List<ScriptFile> files = Psychomode.scripts().broken() != null ? List.of() : Psychomode.scripts().files().stream().filter(f -> f.name().toLowerCase().contains(text) || f.description().toLowerCase().contains(text)).toList();
		if (!always && files.equals(shown)) return;
		shown = files;
		rows.replaceEntries(files.stream().map(Row::new).toList());
	}

	@Override
	public void tick() {
		if (++age % 20 == 0) refresh(false);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g) {
		super.extractRenderState(g);
		String broken = Psychomode.scripts().broken();
		if (broken != null) {
			List<String> lines = Overlay.wrap(font, broken, Math.min(340, width - 40), 10);
			for (int i = 0; i < lines.size(); i++) g.centeredText(font, lines.get(i), width / 2, height / 2 + 10 * i - 5 * lines.size(), Overlay.RED);
		} else if (shown.isEmpty()) g.centeredText(font, Component.translatable("psychomode.none"), width / 2, height / 2, Overlay.GREY);
	}

	@Override
	public void onClose() {
		minecraft.gui.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}

	static void toggle(ScriptFile file) {
		Run run = Psychomode.scripts().last(file.id());
		if (run != null && run.alive()) {
			Psychomode.scripts().stop(run);
			return;
		}
		try {
			Psychomode.scripts().start(file.id(), null);
		} catch (ScriptError e) {
			Psychomode.toast(file.name(), e.getMessage());
		}
	}

	static Component toggleText(Run run) {
		return Component.translatable(run != null && run.alive() ? "psychomode.stop" : "psychomode.run");
	}

	private final class Rows extends ContainerObjectSelectionList<Row> {
		Rows() {
			super(Minecraft.getInstance(), ScriptsScreen.this.width, layout.getContentHeight(), layout.getHeaderHeight(), 30);
		}

		@Override
		public int getRowWidth() {
			return Math.min(340, width - 40);
		}
	}

	private final class Row extends ContainerObjectSelectionList.Entry<Row> {
		private final ScriptFile file;
		private final Button run;
		private final Button more;

		Row(ScriptFile file) {
			this.file = file;
			run = Button.builder(toggleText(null), b -> toggle(file)).size(50, 20).build();
			// The row has room for a few words of it, and a player should know what a script does before it does it.
			if (!file.description().isEmpty()) run.setTooltip(Tooltip.create(Component.literal(file.description())));
			more = Button.builder(Component.literal("…"), b -> minecraft.gui.setScreen(new ScriptScreen(ScriptsScreen.this, file))).size(20, 20)
				.tooltip(Tooltip.create(Component.translatable("psychomode.more"))).createNarration(n -> Component.translatable("psychomode.more")).build();
		}

		@Override
		public void extractContent(GuiGraphicsExtractor g, boolean hovered) {
			Run last = Psychomode.scripts().last(file.id());
			int middle = getContentYMiddle(), y = middle - 10;
			more.setPosition(getContentRight() - 20, y);
			run.setPosition(more.getX() - 54, y);
			run.setMessage(toggleText(last));
			more.extractRenderState(g);
			run.extractRenderState(g);
			Font font = minecraft.font;
			int x = getContentX() + 6, room = run.getX() - x - 6;
			String name = Overlay.cut(font, file.name(), room);
			g.text(font, name, x, y, Overlay.WHITE);
			int after = font.width(name) + 6;
			if (file.internals() && after < room) g.text(font, font.plainSubstrByWidth(Component.translatable("psychomode.internals").getString(), room - after), x + after, y, Overlay.ORANGE);
			if (last != null) g.fill(getContentX(), middle - 11, getContentX() + 2, middle + 10, Overlay.color(last));
			String line = last == null ? file.description() : state(last);
			g.text(font, Overlay.cut(font, line, room), x, middle + 2, last != null && last.state() == Run.State.FAILED ? Overlay.RED : Overlay.GREY);
		}

		@Override
		public List<? extends GuiEventListener> children() {
			return List.of(run, more);
		}

		@Override
		public List<? extends NarratableEntry> narratables() {
			return List.of(run, more);
		}
	}

	static String state(Run r) {
		String state = Component.translatable("psychomode.state." + (Overlay.blocked(r) ? "blocked" : r.state().name().toLowerCase())).getString();
		String detail = r.state() == Run.State.FAILED ? Overlay.reason(r) : r.status;
		return state + " · " + Overlay.time(r) + (detail == null || detail.isEmpty() ? "" : " · " + detail.replace('\n', ' '));
	}
}
