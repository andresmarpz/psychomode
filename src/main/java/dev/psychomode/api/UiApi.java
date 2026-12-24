package dev.psychomode.api;

import com.google.common.hash.Hashing;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.psychomode.Psychomode;
import dev.psychomode.act.Items;
import dev.psychomode.engine.Engine;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import dev.psychomode.ui.AskScreen;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.multiplayer.chat.report.ReportEnvironment;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.gizmos.GizmoProperties;
import net.minecraft.gizmos.GizmoStyle;
import net.minecraft.gizmos.Gizmos;
import net.minecraft.gizmos.TextGizmo;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.scores.DisplaySlot;
import net.minecraft.world.scores.Objective;
import net.minecraft.world.scores.PlayerScoreEntry;
import net.minecraft.world.scores.PlayerTeam;
import net.minecraft.world.scores.Scoreboard;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Predicate;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code ui}, {@code scripts}, {@code store}, {@code memory} and {@code places}. */
public final class UiApi {
	private UiApi() {}

	private record Mark(Run run, List<BlockPos> blocks, Integer entity, int color, String label, boolean through, long until) {}

	private static final List<Mark> MARKS = new ArrayList<>();
	private static final Map<Long, AskScreen> ASKING = new HashMap<>();

	static void register() {
		now("ui.status", a -> {
			a.run().status = a.has(0) ? a.get(0).toString() : "";
			a.run().progress = a.has(1) ? Math.clamp(a.num(1), 0, 1) : -1;
			return null;
		});
		now("ui.toast", a -> {
			String more = a.has(1) ? a.get(1).toString() : null;
			Psychomode.toast(a.text(0), more);
			// An agent does not see the screen, and this is where scripts say why they stopped.
			a.run().log(0, more == null ? a.text(0) : a.text(0) + ": " + more);
			return null;
		});
		now("ui.message", a -> {
			player().sendSystemMessage(Component.literal(a.has(0) ? a.get(0).toString() : ""));
			return null;
		});
		now("ui.highlight", a -> {
			Args.Options o = a.options(1, "color", "seconds", "label", "through");
			Integer entity = a.entity(0);
			MARKS.add(new Mark(a.run(), entity == null ? List.copyOf(a.blocks(0)) : List.of(), entity, color(o.text("color", "#55FFFF")), o.text("label", null),
				o.flag("through", true), System.currentTimeMillis() + (long) (o.num("seconds", 10) * 1000)));
			return null;
		});
		now("ui.clear", a -> {
			forgetMarks(a.run());
			return null;
		});
		now("ui.hud", a -> hud(player()));
		later("ui.ask", a -> {
			List<?> choices = a.has(1) ? a.get(1) instanceof List<?> l && !l.isEmpty() ? l : null : List.of("OK");
			if (choices == null) throw a.bad(1, "a list of answers");
			long call = a.call();
			AskScreen screen = new AskScreen(a.run().name, a.text(0), choices.stream().map(String::valueOf).toList(), answer -> {
				if (ASKING.remove(call) != null) Engine.resolve(call, answer);
			});
			ASKING.put(call, screen);
			Minecraft.getInstance().gui.setScreen(screen);
			return Engine.PENDING;
		});

		now("scripts.list", a -> Psychomode.scripts().files().stream().map(f -> {
			Run r = Psychomode.scripts().last(f.id());
			return map("name", f.id(), "title", f.name(), "description", f.description(), "state", r == null ? null : r.state().name().toLowerCase(), "status", r == null ? null : r.status);
		}).toList());
		now("scripts.run", a -> {
			return Psychomode.scripts().launch(a.text(0), named(a), null).script;
		});
		later("scripts.call", a -> {
			Run child = Psychomode.scripts().launch(a.text(0), named(a), a.run());
			var finish = Api.finish(a, v -> v, () -> Psychomode.scripts().stop(child));
			child.then = () -> finish.accept(switch (child.state()) {
				case DONE -> child.result;
				case FAILED -> failure(child);
				default -> new ScriptError("Stopped", child.name + " was stopped");
			});
			return Engine.PENDING;
		});
		now("scripts.stop", a -> {
			Run r = a.has(0) ? Psychomode.scripts().byName(a.text(0)) : a.run();
			if (r == null || !r.alive()) return false;
			Psychomode.scripts().stop(r);
			return true;
		});
		now("scripts.send", a -> {
			String to = a.text(0), type = a.text(1);
			if (to.equals("*")) {
				if (type.equals("retarget")) throw new ScriptError("TypeError", "scripts.send: retarget goes to one script, by its name, as each has options of its own");
				Events.send(type, a.get(2));
				return null;
			}
			Run r = Psychomode.scripts().byName(to);
			if (r == null) throw new ScriptError("NoScript", "no script " + to + " has run");
			Psychomode.scripts().send(r, type, a.get(2));
			return null;
		});

		now("store.get", a -> a.has(0) ? store(a.run()).getOrDefault(a.text(0), a.get(1)) : store(a.run()));
		now("store.set", a -> {
			Map<String, Object> s = store(a.run());
			if (a.has(1)) s.put(a.text(0), a.get(1));
			else s.remove(a.text(0));
			save(file(a.run()), s);
			return null;
		});
		now("memory.get", a -> a.has(0) ? memory().get(a.text(0), a.get(1)) : memory().all());
		now("memory.set", a -> {
			memory().set(a.text(0), a.get(1));
			return null;
		});
		now("memory.chests", a -> {
			Object item = a.options(0, "item").get("item");
			if (item == null) return Chests.seen(memory(), null);
			Predicate<ItemStack> what = Items.matching(item);
			return Chests.seen(memory(), id -> {
				Identifier full = Identifier.tryParse(id);
				return full != null && what.test(new ItemStack(BuiltInRegistries.ITEM.getValue(full)));
			});
		});
		now("memory.failed", a -> {
			BlockPos at = a.block(0);
			return Failures.note(memory(), dimension(a, 0), at.getX(), at.getY(), at.getZ(), a.text(1), a.text(2), System.currentTimeMillis() / 1000);
		});
		now("memory.failure", a -> {
			BlockPos at = a.block(0);
			return Failures.ask(memory(), dimension(a, 0), at.getX(), at.getY(), at.getZ(), a.text(1), System.currentTimeMillis() / 1000);
		});
		now("memory.worked", a -> {
			BlockPos at = a.block(0);
			Failures.forget(memory(), dimension(a, 0), at.getX(), at.getY(), at.getZ(), a.text(1));
			return null;
		});
		now("places.set", a -> {
			// What places.get gives can be put under another name, also from another dimension.
			return setPlace(a.text(0), a.has(1) ? a.block(1) : player().blockPosition(), dimension(a, 1));
		});
		now("places.get", a -> places().get(a.text(0)));
		now("places.list", a -> places().list());
		now("places.forget", a -> places().forget(a.text(0)));
		now("places.allows", a -> {
			BlockPos at = a.block(0);
			return places().allows(a.text(1), dimension(a, 0), at.getX(), at.getY(), at.getZ());
		});
	}

	/** What the server shows on the screen. */
	private static Object hud(LocalPlayer p) {
		Hud hud = Minecraft.getInstance().gui.hud;
		List<Object> bosses = hud.bossOverlay.events.values().stream().map(b -> (Object) map("name", b.getName().getString(), "progress", b.getProgress())).toList();
		Scoreboard board = p.level().getScoreboard();
		Objective shown = board.getDisplayObjective(DisplaySlot.SIDEBAR);
		Object sidebar = shown == null ? null : map("title", shown.getDisplayName().getString(), "lines", board.listPlayerScores(shown).stream().filter(s -> !s.isHidden())
			.sorted(Comparator.comparingInt(PlayerScoreEntry::value).reversed().thenComparing(PlayerScoreEntry::owner, String.CASE_INSENSITIVE_ORDER)).limit(15)
			.map(s -> map("text", PlayerTeam.formatNameForTeam(board.getPlayersTeam(s.owner()), s.ownerName()).getString(), "score", s.value())).toList());
		boolean title = hud.titleTime > 0;
		return map("title", title ? text(hud.title) : null, "subtitle", title ? text(hud.subtitle) : null, "actionbar", hud.overlayMessageTime > 0 ? text(hud.overlayMessageString) : null, "bosses", bosses, "sidebar", sidebar);
	}

	private static String text(Component c) {
		return c == null ? null : c.getString();
	}

	private static Map<String, Object> named(Args a) {
		Map<String, Object> args = new HashMap<>();
		a.anyOptions(1).values().forEach((k, v) -> args.put(k.toString(), v));
		if (a.text(0).equalsIgnoreCase(a.run().script)) throw new ScriptError("a script can't start itself again");
		return args;
	}

	/** The error a script ended with, for the one that called it. */
	private static ScriptError failure(Run run) {
		ScriptError e = run.failure();
		return new ScriptError(e.name, e.getMessage() + " in " + run.script);
	}

	// ---------- marks in the world ----------

	private static int color(String hex) {
		try {
			return 0xFF000000 | Integer.parseInt(hex.replace("#", ""), 16);
		} catch (NumberFormatException e) {
			throw new ScriptError("TypeError", "ui.highlight: color must be such as \"#55FF55\"");
		}
	}

	public static void draw(LocalPlayer p) {
		if (MARKS.isEmpty()) return;
		long now = System.currentTimeMillis();
		MARKS.removeIf(m -> now > m.until);
		for (Mark m : MARKS) {
			GizmoStyle style = GizmoStyle.strokeAndFill(m.color, 2, m.color & 0xFFFFFF | 0x30000000);
			Vec3 top = null;
			if (m.entity != null) {
				Entity e = p.level().getEntity(m.entity);
				if (e == null) continue;
				AABB box = e.getBoundingBox();
				show(Gizmos.cuboid(box, style), m);
				top = new Vec3(e.getX(), box.maxY + 0.4, e.getZ());
			}
			for (BlockPos b : m.blocks) {
				if (b.distToCenterSqr(p.position()) > 128 * 128) continue;
				show(Gizmos.cuboid(b, style), m);
				if (top == null) top = Vec3.atCenterOf(b).add(0, 0.8, 0);
			}
			if (m.label != null && top != null) show(Gizmos.billboardText(m.label, top, TextGizmo.Style.forColorAndCentered(0xFFFFFFFF)), m);
		}
	}

	private static void show(GizmoProperties g, Mark m) {
		if (m.through) g.setAlwaysOnTop();
	}

	private static void forgetMarks(Run run) {
		MARKS.removeIf(m -> m.run == run);
	}

	public static void forget(Run run) {
		forgetMarks(run);
		SchematicApi.forget(run);
		Internals.forget(run);
		STORES.remove(run.script);
	}

	static void cancel(long call) {
		AskScreen s = ASKING.remove(call);
		if (s != null && Minecraft.getInstance().gui.screen() == s) Minecraft.getInstance().gui.setScreen(null);
	}

	// ---------- what scripts remember ----------

	private static final Gson GSON = new GsonBuilder().serializeNulls().create();
	private static final Map<String, Map<String, Object>> STORES = new HashMap<>();

	/** The memory of the world that is open, which one that is, and the connection it was found out for. */
	private static Memory memory;
	private static Memory.Where where;
	private static Object connection;
	private static boolean told;
	/** The player was told that the memory can't be written. */
	private static boolean unsaved;

	/** What the world, or the server, is known by. */
	private static Memory.Where world() {
		Minecraft mc = Minecraft.getInstance();
		var own = mc.getSingleplayerServer();
		if (own != null) {
			// Another world may be made in the folder of one that was deleted. The seed itself is nowhere to be read, as it
			// shows where ores are, and these few letters of its hash fit too many seeds to find it by trying.
			String name = Memory.fileName("world " + own.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize().getFileName());
			return new Memory.Where(name, Hashing.sha256().hashLong(own.overworld().getSeed()).toString().substring(0, 8), name, false);
		}
		var server = mc.getCurrentServer();
		if (server == null) return new Memory.Where(null, null, null, false);
		if (!server.isRealm()) return new Memory.Where(Memory.fileName("server " + server.ip.toLowerCase(Locale.ROOT)), null, null, server.isLan());
		// A Realm may be at another address each time it is joined, and another one may have its name. The game notes for
		// reports of players which one it is, and which of its worlds.
		String name = Memory.fileName("realm " + server.name);
		return mc.getReportingContext().environment.server() instanceof ReportEnvironment.Server.Realm r
			? new Memory.Where("realm_" + r.realmId(), String.valueOf(r.slotId()), name, false) : new Memory.Where(name, null, null, false);
	}

	static Memory memory() {
		player();
		Object now = Minecraft.getInstance().getConnection();
		if (memory != null && now == connection) return memory;
		Memory.Where next;
		try {
			next = world();
		} catch (RuntimeException e) {
			// As for a server that nothing is known of: the player is told that their areas are missing.
			Psychomode.LOG.error("can't tell which world this is", e);
			next = new Memory.Where(null, null, null, false);
		}
		connection = now;
		// Servers behind one address hand the player on to each other.
		if (memory != null && next.base() != null && next.equals(where)) return memory;
		close();
		where = next;
		told = false;
		memory = Memory.open(Psychomode.dir().resolve("memory"), next);
		connection = now;
		return memory;
	}

	/** The one that a position names, as those of places and chests do, or else where the player is. */
	private static String dimension(Args a, int i) {
		if (!(a.get(i) instanceof Map<?, ?> m) || !(m.get("dimension") instanceof String d)) return here();
		// One dimension has one name, or what is noted under one is not found under the other.
		Identifier id = Identifier.tryParse(d);
		if (id == null || id.getPath().isEmpty()) throw new ScriptError("TypeError", "\"" + d + "\" is no dimension; they are called \"overworld\", \"the_nether\" and \"the_end\"");
		return Items.shorten(id);
	}

	private static String here() {
		return Items.shorten(player().level().dimension().identifier());
	}

	public static Places places() {
		return new Places(memory());
	}

	/** @param dimension null for the one that the player is in */
	public static Map<String, Object> setPlace(String name, BlockPos at, String dimension) {
		return places().set(name, dimension == null ? here() : dimension, at.getX(), at.getY(), at.getZ(), System.currentTimeMillis() / 1000);
	}

	/** Reads the memory while the world is still loading, where it holds up nothing. */
	public static void join() {
		if (Minecraft.getInstance().player != null) memory();
	}

	/** Tells the player when what they marked is not known here, as jobs then keep out of nothing. */
	public static void tellMemory() {
		Memory m = memory();
		if (told || m.start() == Memory.Start.KNOWN) return;
		told = true;
		Psychomode.LOG.warn("the memory of this world began as {}", m.start());
		tell("psychomode.memory." + m.start().name().toLowerCase(Locale.ROOT), m.aside());
	}

	private static void tell(String key, Object more) {
		player().sendSystemMessage(Component.translatable(key, more == null ? "" : more).withStyle(ChatFormatting.YELLOW));
	}

	public static void tick() {
		if (memory == null) return;
		memory.tick();
		if (memory.failures() == 5 && !unsaved) tell("psychomode.memory.unsaved", null);
		unsaved = memory.failures() >= 5;
	}

	/** Writes what is new in the memory, and waits for it. */
	public static void flush() {
		String why = memory == null ? null : memory.flush();
		if (why == null) return;
		Psychomode.LOG.error("the memory of this world could not be written: {}", why);
		Psychomode.toast("Psychomode", Component.translatable("psychomode.memory.unsaved").getString());
	}

	/** Writes the memory and lets go of it, when the world is left. */
	public static void close() {
		flush();
		memory = null;
		connection = null;
	}
	private static Path file(Run run) {
		return Psychomode.dir().resolve("store").resolve(run.script.replaceAll("[^\\w\\-]", "_") + ".json");
	}

	private static Map<String, Object> store(Run run) {
		return STORES.computeIfAbsent(run.script, name -> read(file(run)));
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> read(Path file) {
		try {
			if (Files.exists(file)) return new TreeMap<>((Map<String, Object>) GSON.fromJson(Files.readString(file), Map.class));
		} catch (IOException | RuntimeException e) {
			Psychomode.LOG.warn("{} can't be read", file.getFileName(), e);
		}
		return new TreeMap<>();
	}

	private static void save(Path file, Map<String, Object> values) {
		try {
			Path part = file.resolveSibling(file.getFileName() + ".part");
			Files.createDirectories(file.getParent());
			Files.writeString(part, GSON.toJson(values));
			Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			throw new ScriptError("the value could not be saved: " + e.getMessage());
		}
	}
}
