package dev.psychomode.api;

import dev.psychomode.act.Items;
import dev.psychomode.act.Placing;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import com.mojang.serialization.Dynamic;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.SharedConstants;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.FluidTags;
import net.minecraft.util.datafix.DataFixers;
import net.minecraft.util.datafix.fixes.References;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.FallingBlock;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.LiquidBlockContainer;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BedPart;
import net.minecraft.world.level.block.state.properties.DoubleBlockHalf;
import net.minecraft.world.level.block.state.properties.Property;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Stream;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code schematic}: Litematica's files and placements, and vanilla structure files. */
final class SchematicApi {
	private SchematicApi() {}

	/** What decides how a block is placed. The rest follows from its neighbours, or from power. */
	private static final Set<String> CHOSEN = Set.of("facing", "axis", "half", "type", "rotation", "face", "hinge", "orientation", "attachment", "hanging",
		"vertical_direction", "layers", "candles", "pickles", "eggs", "flower_amount", "segment_amount", "delay", "mode", "inverted", "note", "open");

	/** One block of a schematic, where it goes in the world; {@code inside} for the water in the block before it. */
	private record Cell(BlockPos pos, BlockState state, String text, Placing.Want want, boolean inside) {}

	/** A block's text with only what a builder decides, and those properties; null for what is not placed by hand. */
	private record Chosen(String text, Set<Property<?>> strict) {}

	/** {@code supports}: where the schematic has nothing, but one of its blocks would fall or break without something. */
	private record Read(BlockPos at, List<Cell> cells, Set<String> unknown, List<BlockPos> supports) {}

	/** {@code cells} are the ones with a block to place, {@code empty} the ones without. */
	private record Schematic(Run owner, List<Cell> cells, List<Cell> empty, it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap<String> texts) {}

	private static final Map<Integer, Schematic> OPEN = new HashMap<>();
	private static int next = 1;

	static void register() {
		now("schematic.files", a -> {
			Path dir = folder();
			if (!Files.isDirectory(dir)) return List.of();
			try (Stream<Path> all = Files.walk(dir, 6)) {
				return all.filter(p -> p.toString().matches(".*\\.(litematic|nbt)$")).map(p -> dir.relativize(p).toString().replace('\\', '/')).sorted().toList();
			} catch (IOException e) {
				throw new ScriptError("the schematics folder can't be read: " + e.getMessage());
			}
		});
		now("schematic.placements", a -> placements());
		later("schematic.open", SchematicApi::open);
		later("schematic.save", SaveApi::save);
		now("schematic.todo", SchematicApi::todo);
		now("schematic.state", a -> schematic(a).texts.get(a.block(1).asLong()));
	}

	static void forget(Run run) {
		OPEN.values().removeIf(s -> s.owner == run);
	}

	static Path folder() {
		return FabricLoader.getInstance().getGameDir().resolve("schematics");
	}

	/** What Litematica shows in the world, asked of it without needing it. */
	static List<Object> placements() {
		if (!FabricLoader.getInstance().isModLoaded("litematica")) return List.of();
		try {
			Class<?> data = Class.forName("fi.dy.masa.litematica.data.DataManager");
			Object manager = data.getMethod("getSchematicPlacementManager").invoke(null);
			List<Object> out = new ArrayList<>();
			for (Object p : (Iterable<?>) manager.getClass().getMethod("getAllSchematicsPlacements").invoke(manager)) {
				Class<?> c = p.getClass();
				Object file = c.getMethod("getSchematicFile").invoke(p);
				BlockPos[] box = box(p);
				out.add(map("name", c.getMethod("getName").invoke(p), "file", file == null ? null : file.toString(), "at", Args.at((BlockPos) c.getMethod("getOrigin").invoke(p)),
					"rotation", ((Rotation) c.getMethod("getRotation").invoke(p)).ordinal() * 90, "mirror", ((Enum<?>) c.getMethod("getMirror").invoke(p)).name().toLowerCase(Locale.ROOT),
					"enabled", c.getMethod("isEnabled").invoke(p), "from", Args.at(box[0]), "to", Args.at(box[1])));
			}
			return out;
		} catch (ReflectiveOperationException | LinkageError | ClassCastException e) {
			throw new ScriptError("this version of Litematica can't be asked for its placements: " + e);
		}
	}

	/** The corners of all its parts together. Litematica has such a box itself, but only while it draws one. */
	private static BlockPos[] box(Object placement) throws ReflectiveOperationException {
		Class<?> which = Class.forName("fi.dy.masa.litematica.schematic.placement.SubRegionPlacement$RequiredEnabled");
		BlockPos min = null, max = null;
		for (Object part : ((Map<?, ?>) placement.getClass().getMethod("getSubRegionBoxes", which).invoke(placement, which.getField("ANY").get(null))).values()) {
			for (String corner : List.of("getPos1", "getPos2")) {
				if (!(part.getClass().getMethod(corner).invoke(part) instanceof BlockPos at)) continue;
				min = min == null ? at : BlockPos.min(min, at);
				max = max == null ? at : BlockPos.max(max, at);
			}
		}
		BlockPos origin = (BlockPos) placement.getClass().getMethod("getOrigin").invoke(placement);
		return new BlockPos[] {min == null ? origin : min, max == null ? origin : max};
	}

	private static Object open(Args a) {
		Object source = a.get(0);
		String file;
		BlockPos at;
		int turns;
		String flip;
		if (source instanceof Map<?, ?> m && m.get("file") instanceof String f) {
			Args.Options o = new Args.Options(a.function(), m);
			file = f;
			at = o.block("at");
			turns = (int) o.num("rotation", 0) / 90;
			flip = o.text("mirror", "none");
		} else {
			throw a.bad(0, "{ file, at?, rotation?, mirror? }, such as one of schematic.placements()");
		}
		Mirror mirror = Stream.of(Mirror.values()).filter(v -> v.name().equalsIgnoreCase(flip)).findFirst().orElseThrow(() -> a.bad(0, "a schematic whose mirror is none, left_right or front_back"));
		Rotation rotation = Rotation.values()[Math.floorMod(turns, 4)];
		if (at == null && (rotation != Rotation.NONE || mirror != Mirror.NONE)) throw a.bad(0, "a schematic with a place, at: { x, y, z }, when it is turned or mirrored");
		String dimension = player().level().dimension().identifier().toString();
		Path path = folder().resolve(file).normalize();
		boolean inside = path.startsWith(folder()) || placements().stream().anyMatch(p -> file.equals(((Map<?, ?>) p).get("file")));
		if (!inside) throw new ScriptError("only files in the schematics folder can be opened");
		return Api.work(a, () -> read(path, at, dimension, rotation, mirror), read -> {
			List<Cell> list = ((Read) read).cells;
			if (!a.run().alive()) return null;
			int id = next++;
			var texts = new it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap<String>(list.size());
			for (Cell c : list) if (!c.inside) texts.put(c.pos.asLong(), c.state.isAir() ? "air" : c.text);
			OPEN.put(id, new Schematic(a.run(), list.stream().filter(c -> c.want != null).toList(), list.stream().filter(c -> c.want == null && c.state.isAir()).toList(), texts));
			BlockPos min = list.stream().map(Cell::pos).reduce((u, v) -> BlockPos.min(u, v)).orElse(((Read) read).at);
			BlockPos max = list.stream().map(Cell::pos).reduce((u, v) -> BlockPos.max(u, v)).orElse(((Read) read).at);
			return map("id", id, "from", Args.at(min), "to", Args.at(max), "blocks", list.stream().filter(c -> c.want != null).count(), "materials", materials(list), "unknown", ((Read) read).unknown,
				"supports", ((Read) read).supports.stream().map(Args::at).toList());
		});
	}

	/** Asks each block whether it would stay in a world that holds only the schematic, and if not, beside what it would. */
	private static List<BlockPos> supports(List<Cell> cells) {
		BlockState air = net.minecraft.world.level.block.Blocks.AIR.defaultBlockState();
		Map<BlockPos, BlockState> plan = new HashMap<>();
		for (Cell c : cells) if (!c.inside) plan.put(c.pos, c.state);
		LevelReader level = (LevelReader) java.lang.reflect.Proxy.newProxyInstance(LevelReader.class.getClassLoader(), new Class<?>[] {LevelReader.class}, (self, method, args) -> switch (method.getName()) {
			case "getBlockState" -> plan.getOrDefault((BlockPos) args[0], air);
			case "getFluidState" -> plan.getOrDefault((BlockPos) args[0], air).getFluidState();
			case "getBlockEntity" -> null;
			case "getMinY" -> -4096;
			case "getHeight" -> args == null ? 8192 : 0;
			case "getMaxLocalRawBrightness", "getRawBrightness", "getBrightness" -> 15;
			case "hashCode" -> 1;
			case "equals" -> self == args[0];
			default -> {
				if (method.isDefault()) yield java.lang.reflect.InvocationHandler.invokeDefault(self, method, args);
				Class<?> type = method.getReturnType();
				yield type == boolean.class ? (Object) false : type == int.class ? (Object) 0 : type == float.class ? (Object) 1f : null;
			}
		});
		Set<BlockPos> out = new java.util.LinkedHashSet<>();
		for (Cell c : cells) {
			if (c.inside || c.state.isAir() || c.state.liquid()) continue;
			if (c.state.getBlock() instanceof FallingBlock) {
				if (FallingBlock.isFree(plan.getOrDefault(c.pos.below(), air)) && !plan.getOrDefault(c.pos.below(), air).liquid()) out.add(c.pos.below());
				continue;
			}
			if (stays(c, level)) continue;
			for (Direction d : Direction.values()) {
				BlockPos beside = c.pos.relative(d);
				BlockState there = plan.get(beside);
				if (there != null && !there.isAir()) continue;
				plan.put(beside, net.minecraft.world.level.block.Blocks.STONE.defaultBlockState());
				boolean stays = stays(c, level);
				if (there == null) plan.remove(beside);
				else plan.put(beside, there);
				if (stays) {
					out.add(beside);
					break;
				}
			}
		}
		return List.copyOf(out);
	}

	private static boolean stays(Cell c, LevelReader level) {
		try {
			return c.state.canSurvive(level, c.pos);
		} catch (RuntimeException e) {
			// It asks for more of the world than a schematic has.
			return true;
		}
	}

	/** How many of each item it takes. */
	private static Map<String, Object> materials(List<Cell> cells) {
		Map<String, Integer> n = new TreeMap<>();
		for (Cell c : cells) {
			if (c.want != null) n.merge(item(c), amount(c.state), Integer::sum);
		}
		return new TreeMap<>(n);
	}

	private static String item(Cell c) {
		return Items.id(new net.minecraft.world.item.ItemStack(Placing.item(c.state)));
	}

	private static int amount(BlockState s) {
		for (Property<?> p : s.getProperties()) {
			if (p.getName().equals("type") && Blocks.name(s, p).equals("double")) return 2;
			if (Set.of("layers", "candles", "pickles", "eggs", "flower_amount", "segment_amount").contains(p.getName())) return Integer.parseInt(Blocks.name(s, p));
		}
		return 1;
	}

	private static Schematic schematic(Args a) {
		Object handle = a.get(0) instanceof Map<?, ?> m ? m.get("id") : a.get(0);
		Schematic s = handle instanceof Number n ? OPEN.get(n.intValue()) : null;
		if (s == null) throw a.bad(0, "a schematic from schematic.open");
		return s;
	}

	/**
	 * What is still to do, from the bottom up: {@code missing} blocks, {@code wrong} ones to take away first, and
	 * {@code extra} ones where the schematic has air.
	 */
	private static Object todo(Args a) {
		Schematic s = schematic(a);
		Args.Options o = a.options(1, "limit", "minY", "maxY", "extra", "fluid", "ready", "near");
		int limit = (int) o.num("limit", 256);
		int minY = (int) o.num("minY", -4096), maxY = (int) o.num("maxY", 4096);
		boolean extras = o.flag("extra", true), ready = o.flag("ready", false);
		Boolean fluid = o.get("fluid") instanceof Boolean b ? b : null;
		BlockPos near = o.block("near");
		LocalPlayer p = player();
		record Found(Cell cell, BlockState now, String kind) {}
		List<Found> found = new ArrayList<>();
		int left = 0, unloaded = 0;
		Map<String, Object> missing = new TreeMap<>();
		for (Cell c : extras ? com.google.common.collect.Iterables.concat(s.cells, s.empty) : s.cells) {
			if (c.pos.getY() < minY || c.pos.getY() > maxY) continue;
			if (fluid != null && c.want != null && c.want.fluid() != fluid) continue;
			if (!p.level().hasChunkAt(c.pos)) {
				unloaded++;
				continue;
			}
			BlockState now = p.level().getBlockState(c.pos);
			if (c.inside && !(now.getBlock() instanceof LiquidBlockContainer)) continue;
			String kind;
			if (c.want == null) {
				if (now.isAir() || now.liquid()) continue;
				kind = "extra";
			} else if (c.want.is(now)) {
				continue;
			} else {
				kind = now.canBeReplaced() || c.want.canBecome(now) ? "missing" : "wrong";
				missing.merge(item(c), amount(c.state), (u, v) -> (Integer) u + (Integer) v);
			}
			left++;
			if (near == null && found.size() >= limit || ready && kind.equals("missing") && !(held(p, c.pos) && c.state.canSurvive(p.level(), c.pos))) continue;
			found.add(new Found(c, now, kind));
		}
		if (near != null) found.sort(java.util.Comparator.comparingDouble(f -> Math.hypot(f.cell.pos.getX() - near.getX(), f.cell.pos.getZ() - near.getZ()) + 4 * f.cell.pos.getY()));
		List<Object> out = new ArrayList<>();
		for (Found f : found.subList(0, Math.min(limit, found.size()))) {
			Map<String, Object> item = Args.at(f.cell.pos);
			item.put("block", Blocks.id(f.cell.state));
			item.put("state", f.cell.text);
			item.put("kind", f.kind);
			if (f.cell.want != null) item.put("item", item(f.cell));
			if (!f.kind.equals("missing")) item.put("now", Blocks.put(map(), f.now));
			out.add(item);
		}
		return map("left", left, "unloaded", unloaded, "items", missing, "blocks", out);
	}

	/** Whether something is there to place it against. */
	private static boolean held(LocalPlayer p, BlockPos pos) {
		if (!p.level().getBlockState(pos).canBeReplaced()) return true;
		for (Direction d : Direction.values()) if (!p.level().getBlockState(pos.relative(d)).canBeReplaced()) return true;
		return false;
	}

	// ---------- files ----------

	/** {@code place} is where to put it; null for where it stood, by what the file says. */
	private static Read read(Path path, BlockPos place, String dimension, Rotation rotation, Mirror mirror) {
		CompoundTag root;
		try {
			root = NbtIo.readCompressed(path, NbtAccounter.unlimitedHeap());
		} catch (IOException e) {
			throw new ScriptError("NoFile", "the schematic can't be read: " + e.getMessage());
		}
		BlockPos at = place == null ? stood(root, dimension) : place;
		int version = root.getIntOr("MinecraftDataVersion", root.getIntOr("DataVersion", 0));
		Set<String> unknown = new TreeSet<>();
		List<Cell> out = new ArrayList<>();
		Map<BlockState, Chosen> known = new IdentityHashMap<>();
		var regions = root.getCompound("Regions");
		if (regions.isPresent()) {
			for (String name : regions.get().keySet()) region(regions.get().getCompoundOrEmpty(name), version, unknown, at, rotation, mirror, known, out);
		} else if (root.contains("palette") && root.contains("blocks")) {
			structure(root, version, unknown, at, rotation, mirror, known, out);
		} else {
			throw new ScriptError("NoFile", "that is neither a Litematica file nor a vanilla structure");
		}
		// Each layer in rows, there and back, so a builder never walks a row for nothing.
		out.sort((u, v) -> {
			BlockPos p = u.pos, q = v.pos;
			if (p.getY() != q.getY()) return Integer.compare(p.getY(), q.getY());
			if (p.getZ() != q.getZ()) return Integer.compare(p.getZ(), q.getZ());
			return (p.getZ() & 1) == 0 ? Integer.compare(p.getX(), q.getX()) : Integer.compare(q.getX(), p.getX());
		});
		return new Read(at, out, unknown, supports(out));
	}

	private static BlockPos stood(CompoundTag root, String dimension) {
		Litematic.Origin origin = Litematic.origin(root);
		if (origin == null) throw new ScriptError("TypeError", "schematic.open: the file doesn't say where it stood, so it needs a place: at: { x, y, z }");
		if (origin.dimension() != null && !origin.dimension().equals(dimension)) throw new ScriptError("TypeError", "schematic.open: it stood in " + Blocks.shorten(origin.dimension()) + ", so here it needs a place: at: { x, y, z }");
		return origin.at();
	}

	/** The blocks of a palette, from whichever version of the game; null for one this game does not have. */
	private static List<BlockState> palette(ListTag tags, int version, Set<String> unknown) {
		int current = SharedConstants.getCurrentVersion().dataVersion().version();
		List<BlockState> out = new ArrayList<>(tags.size());
		for (Tag t : tags) {
			if (version > 0 && version < current) t = DataFixers.getDataFixer().update(References.BLOCK_STATE, new Dynamic<>(NbtOps.INSTANCE, t), version, current).getValue();
			CompoundTag c = t instanceof CompoundTag tag ? tag : new CompoundTag();
			// The game writes small letters now; other programs may still write as it did before.
			String id = t.asString().or(() -> c.getString("id")).or(() -> c.getString("Name")).orElse("");
			CompoundTag properties = c.getCompound("properties").or(() -> c.getCompound("Properties")).orElseGet(CompoundTag::new);
			Identifier key = Identifier.tryParse(id);
			Block block = key == null ? null : BuiltInRegistries.BLOCK.getOptional(key).orElse(null);
			if (block == null) {
				unknown.add(id);
				out.add(null);
				continue;
			}
			BlockState s = block.defaultBlockState();
			for (Property<?> p : s.getProperties()) s = with(s, p, properties.getStringOr(p.getName(), ""));
			out.add(s);
		}
		return out;
	}

	private static <T extends Comparable<T>> BlockState with(BlockState s, Property<T> p, String value) {
		return p.getValue(value).map(v -> s.setValue(p, v)).orElse(s);
	}

	/** A region of a .litematic. */
	private static void region(CompoundTag r, int version, Set<String> unknown, BlockPos at, Rotation rotation, Mirror mirror, Map<BlockState, Chosen> known, List<Cell> out) {
		Litematic.Box b = Litematic.box(r);
		int[] cells = Litematic.cells(r);
		List<BlockState> palette = palette(r.getListOrEmpty("BlockStatePalette"), version, unknown);
		int i = 0;
		for (int y = 0; y < b.height(); y++) {
			for (int z = 0; z < b.depth(); z++) {
				for (int x = 0; x < b.width(); x++) add(new BlockPos(b.x() + x, b.y() + y, b.z() + z), palette.get(cells[i++]), at, rotation, mirror, known, out);
			}
		}
	}

	private static void structure(CompoundTag root, int version, Set<String> unknown, BlockPos at, Rotation rotation, Mirror mirror, Map<BlockState, Chosen> known, List<Cell> out) {
		List<BlockState> palette = palette(root.getListOrEmpty("palette"), version, unknown);
		ListTag blocks = root.getListOrEmpty("blocks");
		for (int i = 0; i < blocks.size(); i++) {
			CompoundTag b = blocks.getCompoundOrEmpty(i);
			ListTag p = b.getListOrEmpty("pos");
			add(new BlockPos(p.getIntOr(0, 0), p.getIntOr(1, 0), p.getIntOr(2, 0)), palette.get(b.getIntOr("state", 0)), at, rotation, mirror, known, out);
		}
	}

	private static void add(BlockPos local, BlockState state, BlockPos at, Rotation rotation, Mirror mirror, Map<BlockState, Chosen> known, List<Cell> out) {
		if (state == null || state.is(net.minecraft.world.level.block.Blocks.STRUCTURE_VOID)) return;
		int x = local.getX(), z = local.getZ();
		if (mirror == Mirror.LEFT_RIGHT) z = -z;
		else if (mirror == Mirror.FRONT_BACK) x = -x;
		BlockPos turned = switch (rotation) {
			case NONE -> new BlockPos(x, local.getY(), z);
			case CLOCKWISE_90 -> new BlockPos(-z, local.getY(), x);
			case CLOCKWISE_180 -> new BlockPos(-x, local.getY(), -z);
			case COUNTERCLOCKWISE_90 -> new BlockPos(z, local.getY(), -x);
		};
		BlockState there = state.mirror(mirror).rotate(rotation);
		Chosen chosen = known.computeIfAbsent(there, SchematicApi::chosen);
		BlockPos pos = at.offset(turned);
		out.add(new Cell(pos, there, chosen.text, chosen.strict == null ? null : new Placing.Want(pos, there, chosen.strict), false));
		if (chosen.strict != null && !(there.getBlock() instanceof LiquidBlock) && there.getFluidState().isSource() && there.getFluidState().is(FluidTags.WATER)) {
			BlockState water = net.minecraft.world.level.block.Blocks.WATER.defaultBlockState();
			out.add(new Cell(pos, water, "water", new Placing.Want(pos, water, Set.of()), true));
		}
	}

	private static Chosen chosen(BlockState s) {
		Block b = s.getBlock();
		if (b instanceof LiquidBlock) return new Chosen(Blocks.id(s), s.getFluidState().isSource() ? Set.of() : null);
		boolean second = s.getValues().anyMatch(v -> v.value() == DoubleBlockHalf.UPPER || v.value() == BedPart.HEAD);
		if (s.isAir() || second || !(b.asItem() instanceof BlockItem)) return new Chosen(Blocks.text(s), null);
		Set<Property<?>> strict = new HashSet<>();
		StringBuilder text = new StringBuilder(Blocks.id(s));
		char before = '[';
		for (Property<?> p : s.getProperties()) {
			if (!CHOSEN.contains(p.getName()) || p.getName().equals("half") && s.getValue(p) instanceof DoubleBlockHalf) continue;
			// A chest's halves join by themselves; an iron door opens only by power.
			if (p.getName().equals("type") && b instanceof net.minecraft.world.level.block.ChestBlock) continue;
			if (p.getName().equals("open") && Blocks.id(s).startsWith("iron_")) continue;
			strict.add(p);
			text.append(before).append(p.getName()).append('=').append(Blocks.name(s, p));
			before = ',';
		}
		if (before == ',') text.append(']');
		return new Chosen(text.toString(), strict);
	}
}
