import com.mojang.brigadier.StringReader;
import dev.psychomode.api.Litematic;
import dev.psychomode.act.Placing;
import net.minecraft.SharedConstants;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.LongArrayTag;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.StringTag;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;

import java.io.ByteArrayOutputStream;
import java.lang.reflect.Method;
import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/**
 * What Java does with schematics, for the Blood port (packages/pm_schematic): its choices for every block, what
 * mirroring and turning make of states, and what {@code SchematicApi.read} gives for files made here.
 *
 * <pre>java SchematicGolden out.txt folder-of-dev/schematics.mjs [all.txt]</pre>
 * {@code all.txt} gets every state under every mirroring and turning, too big to keep, for a check by hand.
 */
public final class SchematicGolden {
	private static final Random random = new Random(7);
	private static final Class<?> API = load("dev.psychomode.api.SchematicApi");

	private static Class<?> load(String name) {
		try {
			return Class.forName(name);
		} catch (ClassNotFoundException e) {
			throw new IllegalStateException(e);
		}
	}

	private static Object call(String method, Class<?>[] types, Object... args) throws Exception {
		Method m = API.getDeclaredMethod(method, types);
		m.setAccessible(true);
		return m.invoke(null, args);
	}

	private static Object part(Object record, String name) throws Exception {
		for (RecordComponent c : record.getClass().getRecordComponents()) {
			if (!c.getName().equals(name)) continue;
			c.getAccessor().setAccessible(true);
			return c.getAccessor().invoke(record);
		}
		throw new IllegalArgumentException(name);
	}

	private static String text(BlockState s) {
		return BlockStateParser.serialize(s);
	}

	private static String shorten(String id) {
		return id.startsWith("minecraft:") ? id.substring(10) : id;
	}

	private static String item(BlockState s) {
		return shorten(BuiltInRegistries.ITEM.getKey(Placing.item(s)).toString());
	}

	public static void main(String[] args) throws Exception {
		SharedConstants.tryDetectVersion();
		Bootstrap.bootStrap();
		// Tags come with a world, and without this one no water would be water.
		for (var fluid : List.of(net.minecraft.world.level.material.Fluids.WATER, BuiltInRegistries.FLUID.getValue(net.minecraft.resources.Identifier.withDefaultNamespace("flowing_water")))) {
			var holder = BuiltInRegistries.FLUID.wrapAsHolder(fluid);
			Method bind = holder.getClass().getDeclaredMethod("bindTags", java.util.Collection.class);
			bind.setAccessible(true);
			bind.invoke(holder, List.of(net.minecraft.tags.FluidTags.WATER));
		}
		StringBuilder out = new StringBuilder();
		List<Block> blocks = BuiltInRegistries.BLOCK.stream().toList();

		for (Block b : blocks) {
			String id = shorten(BuiltInRegistries.BLOCK.getKey(b).toString());
			String item = b.asItem() instanceof net.minecraft.world.item.BlockItem ? shorten(BuiltInRegistries.ITEM.getKey(b.asItem()).toString()) : "-";
			if (!item.equals(id)) out.append("I ").append(id).append(' ').append(item).append('\n');
		}

		// What a builder decides, of a state or two of every block.
		for (Block b : blocks) {
			List<BlockState> states = b.getStateDefinition().getPossibleStates();
			Set<BlockState> some = new LinkedHashSet<>();
			some.add(b.defaultBlockState());
			some.add(states.get(random.nextInt(states.size())));
			for (BlockState s : some) {
				Object chosen = call("chosen", new Class<?>[] {BlockState.class}, s);
				boolean wanted = part(chosen, "strict") != null;
				boolean water = wanted && !(s.getBlock() instanceof LiquidBlock) && s.getFluidState().isSource() && s.getFluidState().is(net.minecraft.tags.FluidTags.WATER);
				int amount = (int) call("amount", new Class<?>[] {BlockState.class}, s);
				out.append("C ").append(text(s)).append('|').append(part(chosen, "text")).append('|').append(wanted ? 1 : 0).append('|').append(water ? 1 : 0)
					.append('|').append(wanted ? item(s) : "").append('|').append(amount).append('\n');
			}
		}

		// Mirrored, then turned: a state or two of every block that changes at all.
		StringBuilder all = args.length > 2 ? new StringBuilder() : null;
		for (Block b : blocks) {
			List<BlockState> states = b.getStateDefinition().getPossibleStates();
			List<BlockState> changing = new ArrayList<>();
			for (BlockState s : states) {
				boolean changes = false;
				for (Mirror m : Mirror.values()) {
					for (Rotation r : Rotation.values()) {
						BlockState to = s.mirror(m).rotate(r);
						changes |= to != s;
						if (all != null && (m != Mirror.NONE || r != Rotation.NONE)) all.append(text(s)).append('|').append(m.ordinal()).append('|').append(r.ordinal()).append('|').append(text(to)).append('\n');
					}
				}
				if (changes) changing.add(s);
			}
			if (states.size() > 1 && states.getFirst().getProperties().stream().anyMatch(p -> Set.of("facing", "axis", "rotation", "north", "shape", "orientation", "hinge").contains(p.getName()))) {
				BlockState s = states.get(random.nextInt(states.size()));
				for (Mirror m : Mirror.values()) {
					for (Rotation r : Rotation.values()) {
						if (m == Mirror.NONE && r == Rotation.NONE) continue;
						out.append("T ").append(text(s)).append('|').append(m.ordinal()).append('|').append(r.ordinal()).append('|').append(text(s.mirror(m).rotate(r))).append('\n');
					}
				}
			}
		}
		if (all != null) Files.writeString(Path.of(args[2]), all);

		files(out, blocks, Path.of(args[1]));
		Files.writeString(Path.of(args[0]), out);
	}

	// ---------- files ----------

	private static CompoundTag entry(BlockState s) {
		CompoundTag out = new CompoundTag();
		out.putString("Name", BuiltInRegistries.BLOCK.getKey(s.getBlock()).toString());
		if (s.getProperties().isEmpty()) return out;
		CompoundTag properties = new CompoundTag();
		for (var p : s.getProperties()) properties.putString(p.getName(), name(s, p));
		out.put("Properties", properties);
		return out;
	}

	private static <T extends Comparable<T>> String name(BlockState s, net.minecraft.world.level.block.state.properties.Property<T> p) {
		return p.getName(s.getValue(p));
	}

	private static CompoundTag xyz(int x, int y, int z) {
		CompoundTag out = new CompoundTag();
		out.putInt("x", x);
		out.putInt("y", y);
		out.putInt("z", z);
		return out;
	}

	/** A region with a palette of {@code states} (air first) and random cells. */
	private static CompoundTag region(List<BlockState> states, int x, int y, int z, int w, int h, int d) {
		ListTag palette = new ListTag();
		for (BlockState s : states) palette.add(entry(s));
		int[] cells = new int[Math.abs(w * h * d)];
		for (int i = 0; i < cells.length; i++) cells[i] = random.nextInt(states.size());
		CompoundTag region = new CompoundTag();
		region.put("Position", xyz(x, y, z));
		region.put("Size", xyz(w, h, d));
		region.put("BlockStatePalette", palette);
		region.put("BlockStates", new LongArrayTag(Litematic.pack(cells, states.size())));
		return region;
	}

	private static List<BlockState> palette(List<Block> blocks, int size) {
		List<BlockState> out = new ArrayList<>();
		out.add(net.minecraft.world.level.block.Blocks.AIR.defaultBlockState());
		while (out.size() < size) {
			// Half of them from blocks that are turned or hard to place.
			String[] hard = {"oak_stairs", "oak_slab", "oak_door", "white_bed", "chest", "oak_log", "wall_torch", "torch", "oak_sign", "oak_wall_sign", "rail", "redstone_wire",
				"water", "lava", "kelp", "seagrass", "tall_seagrass", "iron_door", "iron_trapdoor", "oak_trapdoor", "candle", "snow", "sea_pickle", "vine", "oak_fence", "cobblestone_wall", "repeater", "lever", "structure_void"};
			Block b = random.nextBoolean() ? BuiltInRegistries.BLOCK.getValue(net.minecraft.resources.Identifier.withDefaultNamespace(hard[random.nextInt(hard.length)])) : blocks.get(random.nextInt(blocks.size()));
			List<BlockState> states = b.getStateDefinition().getPossibleStates();
			out.add(states.get(random.nextInt(states.size())));
		}
		return out;
	}

	private static byte[] bytes(CompoundTag root) throws Exception {
		ByteArrayOutputStream to = new ByteArrayOutputStream();
		NbtIo.writeCompressed(root, to);
		return to.toByteArray();
	}

	private static CompoundTag litematic(Map<String, CompoundTag> regions) {
		CompoundTag all = new CompoundTag();
		regions.forEach(all::put);
		CompoundTag root = new CompoundTag();
		root.putInt("MinecraftDataVersion", SharedConstants.getCurrentVersion().dataVersion().version());
		root.putInt("Version", 7);
		root.put("Regions", all);
		return root;
	}

	private static void files(StringBuilder out, List<Block> blocks, Path hand) throws Exception {
		List<byte[]> files = new ArrayList<>();
		for (String name : List.of("hut")) files.add(Files.readAllBytes(hand.resolve(name + ".nbt")));
		// One region, a palette that needs 5 bits, cells that lie over two longs.
		files.add(bytes(litematic(Map.of("Main", region(palette(blocks, 20), 0, 0, 0, 7, 5, 6)))));
		// Two regions, apart from each other, with sizes that reach back.
		files.add(bytes(litematic(Map.of("a", region(palette(blocks, 6), 3, 2, 3, -4, -3, -2), "b", region(palette(blocks, 40), 20, -5, -30, 9, 4, -5)))));
		// Blocks that there are none of, and an entry as another program writes it.
		CompoundTag odd = region(palette(blocks, 4), 0, 0, 0, 4, 2, 4);
		ListTag palette = odd.getListOrEmpty("BlockStatePalette");
		CompoundTag gone = new CompoundTag();
		gone.putString("Name", "othermod:gadget");
		palette.set(1, gone);
		CompoundTag lower = new CompoundTag();
		lower.putString("id", "oak_stairs");
		CompoundTag properties = new CompoundTag();
		properties.putString("facing", "west");
		properties.putString("half", "sideways");
		properties.putString("nothing", "true");
		lower.put("properties", properties);
		palette.set(2, lower);
		palette.set(3, StringTag.valueOf("minecraft:cobblestone"));
		files.add(bytes(litematic(Map.of("Main", odd))));

		Path scratch = Files.createTempFile("golden", ".nbt");
		Set<Block> used = new LinkedHashSet<>();
		for (int f = 0; f < files.size(); f++) {
			Files.write(scratch, files.get(f));
			out.append("F ").append(Base64.getEncoder().encodeToString(files.get(f))).append('\n');
			Rotation[] turns = Rotation.values();
			Mirror[] mirrors = Mirror.values();
			for (int way = 0; way < 6; way++) {
				Rotation rotation = turns[way % 4];
				Mirror mirror = mirrors[way / 2 % 3];
				BlockPos at = new BlockPos(100 - way * 37, 64, -7 * way);
				Object read = call("read", new Class<?>[] {Path.class, BlockPos.class, String.class, Rotation.class, Mirror.class}, scratch, at, "minecraft:overworld", rotation, mirror);
				out.append("R ").append(mirror.ordinal()).append(' ').append(rotation.ordinal()).append(' ').append(at.getX()).append(' ').append(at.getY()).append(' ').append(at.getZ()).append('\n');
				List<?> cells = (List<?>) part(read, "cells");
				for (Object cell : cells) {
					BlockPos p = (BlockPos) part(cell, "pos");
					BlockState s = (BlockState) part(cell, "state");
					used.add(s.getBlock());
					boolean wanted = part(cell, "want") != null;
					out.append("c ").append(p.getX()).append(' ').append(p.getY()).append(' ').append(p.getZ()).append(' ').append((boolean) part(cell, "inside") ? 1 : 0)
						.append(' ').append(wanted ? 1 : 0).append(' ').append(part(cell, "text")).append(' ').append(text(s)).append('\n');
				}
				for (Object u : (Set<?>) part(read, "unknown")) out.append("u ").append(u).append('\n');
				// As SchematicApi.materials, which names items by stacks that only a world can make.
				Map<String, Integer> materials = new java.util.TreeMap<>();
				for (Object cell : cells) {
					BlockState s = (BlockState) part(cell, "state");
					if (part(cell, "want") != null) materials.merge(item(s), (int) call("amount", new Class<?>[] {BlockState.class}, s), Integer::sum);
				}
				for (var m : materials.entrySet()) out.append("m ").append(m.getKey()).append(' ').append(m.getValue()).append('\n');
			}
			// The entries of the palettes, as the states of all the blocks in them are needed to load the file.
			CompoundTag root = NbtIo.readCompressed(scratch, net.minecraft.nbt.NbtAccounter.unlimitedHeap());
			List<ListTag> palettes = new ArrayList<>();
			root.getCompoundOrEmpty("Regions").keySet().forEach(k -> palettes.add(root.getCompoundOrEmpty("Regions").getCompoundOrEmpty(k).getListOrEmpty("BlockStatePalette")));
			palettes.add(root.getListOrEmpty("palette"));
			for (ListTag p : palettes) {
				for (int i = 0; i < p.size(); i++) {
					String id = p.get(i).asString().orElse(p.getCompoundOrEmpty(i).getStringOr("Name", p.getCompoundOrEmpty(i).getStringOr("id", "")));
					var key = net.minecraft.resources.Identifier.tryParse(id);
					if (key != null) BuiltInRegistries.BLOCK.getOptional(key).ifPresent(used::add);
				}
			}
		}
		Files.delete(scratch);
		for (Block b : used) {
			out.append("S ").append(text(b.defaultBlockState()));
			for (BlockState s : b.getStateDefinition().getPossibleStates()) if (s != b.defaultBlockState()) out.append(' ').append(text(s));
			out.append('\n');
		}
	}
}
