package dev.psychomode.api;

import com.mojang.serialization.DynamicOps;
import dev.psychomode.Psychomode;
import dev.psychomode.engine.ScriptError;
import it.unimi.dsi.fastutil.objects.Reference2IntOpenHashMap;
import net.minecraft.SharedConstants;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.DoubleTag;
import net.minecraft.nbt.IntArrayTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.Tag;
import net.minecraft.util.ProblemReporter;
import net.minecraft.world.ItemStackWithSlot;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.entity.BarrelBlockEntity;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.ChestBlockEntity;
import net.minecraft.world.level.block.entity.ShulkerBoxBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.storage.TagValueOutput;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code schematic.save}: an area of the loaded world as a {@link Litematic}. */
final class SaveApi {
	private SaveApi() {}

	/** The most blocks in one file, as in one {@code region}. */
	private static final int BLOCKS = 4_000_000;

	/** What a block entity was when the script asked: it goes in the file only if its block is still the same then. */
	private record Tile(BlockPos at, BlockState state, CompoundTag tag) {}

	/** The loaded chunks under an area. */
	private record Chunks(int x, int z, int width, LevelChunk[] all) {
		LevelChunk at(int blockX, int blockZ) {
			return all[((blockZ >> 4) - z) * width + (blockX >> 4) - x];
		}
	}

	static Object save(Args a) {
		LocalPlayer p = player();
		ClientLevel level = (ClientLevel) p.level();
		String name = Litematic.name(a.text(0));
		if (name == null) throw a.bad(0, "the name of a file in the schematics folder, such as \"house\" or \"town/house\"");
		BlockPos u = a.block(1), v = a.block(2);
		Args.Options o = a.options(3, "overwrite", "contents", "entities");
		boolean overwrite = o.flag("overwrite", false), contents = o.flag("contents", false);

		BlockPos low = BlockPos.min(u, v), high = BlockPos.max(u, v);
		BlockPos min = low.atY(Math.max(low.getY(), level.getMinY())), max = high.atY(Math.min(high.getY(), level.getMaxY()));
		if (min.getY() > max.getY()) throw new ScriptError("RangeError", a.function() + ": the world goes from y " + level.getMinY() + " to " + level.getMaxY());
		long floor = (max.getX() - (long) min.getX() + 1) * (max.getZ() - (long) min.getZ() + 1);
		if (floor > BLOCKS || floor * (max.getY() - min.getY() + 1) > BLOCKS) throw new ScriptError("RangeError", a.function() + ": at most " + BLOCKS + " blocks in one file");

		// All of it is taken hold of now, so an area that is walked out of meanwhile doesn't change halfway.
		Chunks chunks = chunks(level, min, max);
		List<BlockPos> unseen = new ArrayList<>();
		List<Tile> tiles = tiles(p, chunks, min, max, contents, unseen);
		ListTag entities = o.flag("entities", true) ? entities(level, min, max) : new ListTag();
		Litematic.Origin origin = new Litematic.Origin(min, level.dimension().identifier().toString());
		Path folder = SchematicApi.folder();
		return Api.work(a, () -> {
			int solid = write(chunks, min, max, tiles, entities, origin, folder, name, overwrite);
			Map<String, Object> out = map("file", name, "from", Args.at(min), "to", Args.at(max), "blocks", solid, "entities", entities.size());
			if (contents) out.put("unseen", unseen.stream().map(Args::at).toList());
			return out;
		}, done -> done);
	}

	/** Half an area would look like a whole one to every program that reads the file, so there is none. */
	private static Chunks chunks(ClientLevel level, BlockPos min, BlockPos max) {
		int x = min.getX() >> 4, z = min.getZ() >> 4, width = (max.getX() >> 4) - x + 1, depth = (max.getZ() >> 4) - z + 1;
		LevelChunk[] all = new LevelChunk[width * depth];
		boolean whole = true;
		for (int i = 0; i < all.length; i++) whole &= (all[i] = level.getChunkSource().getChunk(x + i % width, z + i / width, ChunkStatus.FULL, false)) != null;
		if (whole) return new Chunks(x, z, width, all);
		List<String> gaps = Survey.boxes(x, z, width, depth, i -> all[i] == null).stream().map(b -> "x " + Math.max(min.getX(), b.minX() * 16) + " to " + Math.min(max.getX(), b.maxX() * 16 + 15)
			+ ", z " + Math.max(min.getZ(), b.minZ() * 16) + " to " + Math.min(max.getZ(), b.maxZ() * 16 + 15)).toList();
		throw new ScriptError("NotLoaded", "schematic.save: nothing is known of " + String.join("; ", gaps.subList(0, Math.min(5, gaps.size()))) + (gaps.size() > 5 ? " and " + (gaps.size() - 5) + " more" : "") + "; go nearer, or save less");
	}

	private static int write(Chunks chunks, BlockPos min, BlockPos max, List<Tile> tiles, ListTag entities, Litematic.Origin origin, Path folder, String name, boolean overwrite) throws java.io.IOException {
		int w = max.getX() - min.getX() + 1, h = max.getY() - min.getY() + 1, d = max.getZ() - min.getZ() + 1;
		int[] cells = new int[w * h * d];
		ListTag palette = new ListTag();
		Reference2IntOpenHashMap<BlockState> index = new Reference2IntOpenHashMap<>();
		index.defaultReturnValue(-1);
		BlockState air = net.minecraft.world.level.block.Blocks.AIR.defaultBlockState();
		index.put(air, 0);
		palette.add(state(air));
		int solid = 0;
		BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
		for (int z = 0; z < d; z++) {
			for (int x = 0; x < w; x++) {
				LevelChunk chunk = chunks.at(min.getX() + x, min.getZ() + z);
				for (int y = 0; y < h; y++) {
					BlockState s = chunk.getBlockState(at.set(min.getX() + x, min.getY() + y, min.getZ() + z));
					int i = index.getInt(s);
					if (i < 0) {
						index.put(s, i = palette.size());
						palette.add(state(s));
					}
					cells[(y * d + z) * w + x] = i;
					if (!s.isAir()) solid++;
				}
			}
		}
		ListTag kept = new ListTag();
		for (Tile t : tiles) {
			BlockPos p = t.at.subtract(min);
			if (index.getInt(t.state) != cells[(p.getY() * d + p.getZ()) * w + p.getX()]) continue;
			t.tag.putInt("x", p.getX());
			t.tag.putInt("y", p.getY());
			t.tag.putInt("z", p.getZ());
			kept.add(t.tag);
		}
		String title = name.substring(name.lastIndexOf('/') + 1, name.lastIndexOf('.'));
		Litematic.store(Litematic.file(title, origin, w, h, d, palette, cells, solid, kept, entities, SharedConstants.getCurrentVersion().dataVersion().version(), System.currentTimeMillis()), folder, name, overwrite);
		return solid;
	}

	/** With the names that Litematica writes, and older programs read; the game itself has others now. */
	private static CompoundTag state(BlockState s) {
		CompoundTag out = new CompoundTag();
		out.putString("Name", BuiltInRegistries.BLOCK.getKey(s.getBlock()).toString());
		if (s.getProperties().isEmpty()) return out;
		CompoundTag properties = new CompoundTag();
		for (Property<?> p : s.getProperties()) properties.putString(p.getName(), Blocks.name(s, p));
		out.put("Properties", properties);
		return out;
	}

	// ---------- block entities ----------

	/**
	 * With what the server tells everybody of them, and no more: the client has empty chests and cold furnaces wherever
	 * nobody has looked, and that must not go into a file as if it were so.
	 *
	 * @param unseen gets those whose contents were asked for and are not known
	 */
	private static List<Tile> tiles(LocalPlayer p, Chunks chunks, BlockPos min, BlockPos max, boolean contents, List<BlockPos> unseen) {
		List<Tile> out = new ArrayList<>();
		for (LevelChunk chunk : chunks.all) {
			for (BlockEntity e : List.copyOf(chunk.getBlockEntities().values())) {
				BlockPos at = e.getBlockPos();
				if (e.isRemoved() || !inside(min, max, at)) continue;
				CompoundTag tag;
				try {
					tag = e.getUpdateTag(p.registryAccess()).copy();
				} catch (RuntimeException broken) {
					Psychomode.LOG.warn("what is in {} at {} can't be saved", e.getBlockState(), at, broken);
					tag = new CompoundTag();
				}
				tag.putString("id", BuiltInRegistries.BLOCK_ENTITY_TYPE.getKey(e.getType()).toString());
				if (contents && (e instanceof ChestBlockEntity || e instanceof BarrelBlockEntity || e instanceof ShulkerBoxBlockEntity)) {
					ListTag items = items(p, at);
					if (items == null) unseen.add(at.immutable());
					else tag.put("Items", items);
				}
				out.add(new Tile(at.immutable(), e.getBlockState(), tag));
			}
		}
		return out;
	}

	private static ListTag items(LocalPlayer p, BlockPos at) {
		String dimension = Blocks.shorten(p.level().dimension().identifier().toString());
		if (Chests.keptOut(UiApi.memory(), dimension, Args.at(at))) return null;
		List<ItemStackWithSlot> seen = ByHand.seen(p, at);
		if (seen == null) return null;
		DynamicOps<Tag> ops = p.registryAccess().createSerializationContext(NbtOps.INSTANCE);
		ListTag out = new ListTag();
		for (ItemStackWithSlot s : seen) out.add(ItemStackWithSlot.CODEC.encodeStart(ops, s).getOrThrow());
		return out;
	}

	private static boolean inside(BlockPos min, BlockPos max, BlockPos p) {
		return p.getX() >= min.getX() && p.getX() <= max.getX() && p.getY() >= min.getY() && p.getY() <= max.getY() && p.getZ() >= min.getZ() && p.getZ() <= max.getZ();
	}

	// ---------- entities ----------

	/** All but players. Who rides on another is in that one's {@code Passengers}. */
	private static ListTag entities(ClientLevel level, BlockPos min, BlockPos max) {
		ListTag out = new ListTag();
		for (Entity e : level.entitiesForRendering()) {
			if (e instanceof Player || !e.isAlive() || !inside(min, max, e.blockPosition())) continue;
			try {
				TagValueOutput to = TagValueOutput.createWithContext(ProblemReporter.DISCARDING, level.registryAccess());
				if (!e.save(to)) continue;
				CompoundTag tag = to.buildResult();
				move(tag, min);
				out.add(tag);
			} catch (RuntimeException broken) {
				Psychomode.LOG.warn("{} can't be saved", e, broken);
			}
		}
		return out;
	}

	/** Counts the places in it from the corner, as Litematica does, and leaves out what a client can't know. */
	private static void move(CompoundTag tag, BlockPos min) {
		ListTag pos = tag.getListOrEmpty("Pos"), moved = new ListTag();
		int[] corner = {min.getX(), min.getY(), min.getZ()};
		for (int i = 0; i < pos.size(); i++) moved.add(DoubleTag.valueOf(pos.getDoubleOr(i, 0) - corner[i]));
		tag.put("Pos", moved);
		for (String key : List.of("block_pos", "leash", "home_pos")) {
			// A leash may also name who holds it.
			int[] at = tag.getIntArray(key).orElse(null);
			if (at == null || at.length != 3) continue;
			tag.put(key, new IntArrayTag(new int[] {at[0] - corner[0], at[1] - corner[1], at[2] - corner[2]}));
		}
		// The bed is one of the world, and Litematica would leave it as it is.
		tag.remove("sleeping_pos");
		for (String key : List.of("Items", "Inventory")) if (tag.getListOrEmpty(key).isEmpty()) tag.remove(key);
		for (Tag rider : tag.getListOrEmpty("Passengers")) if (rider instanceof CompoundTag c) move(c, min);
	}
}
