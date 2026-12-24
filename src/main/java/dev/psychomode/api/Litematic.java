package dev.psychomode.api;

import dev.psychomode.engine.ScriptError;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.LongArrayTag;
import net.minecraft.nbt.NbtIo;

import java.io.IOException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Set;

/**
 * The file of Litematica, as {@code docs/LITEMATIC.md} has it: where its cells lie, how they are packed, where it stood, and
 * where files may go. Knows nothing of blocks: a cell is a number, the index into the palette.
 */
public final class Litematic {
	private Litematic() {}

	public static final int VERSION = 7, SUB_VERSION = 1;
	/** What Litematica doesn't know has a place of its own, so that it never means something else there. */
	private static final String OURS = "Psychomode";
	private static final String END = ".litematic";
	/** Folders in folders; {@code schematic.files} looks 6 deep. */
	private static final int DEEP = 5;
	/** Windows opens a device for these, whatever comes after the dot. */
	private static final Set<String> DEVICES = Set.of("con", "prn", "aux", "nul", "conin$", "conout$");

	/** The cells of a region from its lowest corner, which is counted from the origin of the file. */
	public record Box(int x, int y, int z, int width, int height, int depth) {}

	/** Where position 0 0 0 of the file stood; the dimension as "minecraft:overworld", or null. */
	public record Origin(BlockPos at, String dimension) {}

	// ---------- cells ----------

	/** A negative size reaches back from the position, which it includes. */
	public static Box box(CompoundTag region) {
		CompoundTag at = region.getCompoundOrEmpty("Position"), size = region.getCompoundOrEmpty("Size");
		int w = size.getIntOr("x", 0), h = size.getIntOr("y", 0), d = size.getIntOr("z", 0);
		return new Box(at.getIntOr("x", 0) + Math.min(0, w + 1), at.getIntOr("y", 0) + Math.min(0, h + 1), at.getIntOr("z", 0) + Math.min(0, d + 1), Math.abs(w), Math.abs(h), Math.abs(d));
	}

	/** How many bits a cell takes with a palette of that size. */
	public static int bits(int palette) {
		return Math.max(2, 32 - Integer.numberOfLeadingZeros(palette - 1));
	}

	/** Without gaps, so a cell may begin in one long and end in the next. */
	public static long[] pack(int[] cells, int palette) {
		int bits = bits(palette);
		long[] out = new long[Math.toIntExact(((long) cells.length * bits + 63) / 64)];
		for (int i = 0; i < cells.length; i++) {
			long bit = (long) i * bits;
			int word = (int) (bit >> 6), shift = (int) (bit & 63);
			out[word] |= (long) cells[i] << shift;
			if (shift + bits > 64) out[word + 1] |= (long) cells[i] >>> (64 - shift);
		}
		return out;
	}

	/** The cells of a region: x goes first, then z, then y. */
	public static int[] cells(CompoundTag region) {
		Box b = box(region);
		int palette = region.getListOrEmpty("BlockStatePalette").size(), bits = bits(palette);
		long[] data = region.getLongArray("BlockStates").orElse(new long[0]);
		long room = data.length * 64L / bits, floor = (long) b.width * b.depth;
		// One after the other, as three sides multiplied may be too much for a long.
		if (b.width < 0 || b.height < 0 || b.depth < 0 || floor > room || floor * b.height > Math.min(room, Integer.MAX_VALUE - 8)) throw new ScriptError("NoFile", "the schematic is cut short");
		int[] out = new int[(int) floor * b.height];
		long mask = (1L << bits) - 1;
		for (int i = 0; i < out.length; i++) {
			long bit = (long) i * bits;
			int word = (int) (bit >> 6), shift = (int) (bit & 63);
			long v = data[word] >>> shift;
			if (shift + bits > 64) v |= data[word + 1] << (64 - shift);
			out[i] = (int) (v & mask);
			if (out[i] >= palette) throw new ScriptError("NoFile", "the schematic is damaged: a block that is not in its palette");
		}
		return out;
	}

	// ---------- the file ----------

	/**
	 * One region with its lowest corner at 0 0 0.
	 *
	 * @param at       where that corner stood
	 * @param palette  as {@code Name} and {@code Properties}; the first has to be air, as Litematica puts it there itself
	 * @param solid    how many cells are not air
	 * @param tiles    block entities, their x, y and z counted from the corner
	 * @param entities the same with their {@code Pos}
	 */
	public static CompoundTag file(String name, Origin at, int width, int height, int depth, ListTag palette, int[] cells, int solid, ListTag tiles, ListTag entities, int dataVersion, long time) {
		CompoundTag region = new CompoundTag();
		region.put("Position", xyz(0, 0, 0));
		region.put("Size", xyz(width, height, depth));
		region.put("BlockStatePalette", palette);
		region.put("BlockStates", new LongArrayTag(pack(cells, palette.size())));
		region.put("TileEntities", tiles);
		region.put("Entities", entities);
		region.put("PendingBlockTicks", new ListTag());
		region.put("PendingFluidTicks", new ListTag());
		CompoundTag regions = new CompoundTag();
		regions.put(name, region);

		CompoundTag meta = new CompoundTag();
		meta.putString("Name", name);
		meta.putString("Author", "Psychomode");
		// For whoever places it by hand. Programs read the numbers below.
		meta.putString("Description", "Stood at " + at.at.getX() + " " + at.at.getY() + " " + at.at.getZ() + " in " + at.dimension);
		meta.putInt("RegionCount", 1);
		meta.putInt("TotalVolume", cells.length);
		meta.putInt("TotalBlocks", solid);
		meta.putLong("TimeCreated", time);
		meta.putLong("TimeModified", time);
		meta.put("EnclosingSize", xyz(width, height, depth));

		CompoundTag ours = new CompoundTag();
		ours.put("Origin", xyz(at.at.getX(), at.at.getY(), at.at.getZ()));
		ours.putString("Dimension", at.dimension);

		CompoundTag root = new CompoundTag();
		root.putInt("MinecraftDataVersion", dataVersion);
		root.putInt("Version", VERSION);
		root.putInt("SubVersion", SUB_VERSION);
		root.put("Metadata", meta);
		root.put("Regions", regions);
		root.put(OURS, ours);
		return root;
	}

	/** Where a file stood, or null when it doesn't say so. */
	public static Origin origin(CompoundTag root) {
		CompoundTag ours = root.getCompoundOrEmpty(OURS), at = ours.getCompoundOrEmpty("Origin");
		if (at.getInt("x").isEmpty() || at.getInt("y").isEmpty() || at.getInt("z").isEmpty()) return null;
		return new Origin(new BlockPos(at.getIntOr("x", 0), at.getIntOr("y", 0), at.getIntOr("z", 0)), ours.getString("Dimension").orElse(null));
	}

	private static CompoundTag xyz(int x, int y, int z) {
		CompoundTag out = new CompoundTag();
		out.putInt("x", x);
		out.putInt("y", y);
		out.putInt("z", z);
		return out;
	}

	// ---------- where it goes ----------

	/** A name such as "market/hall" as a path from the folder, with its ending; null when it could lead anywhere else. */
	public static String name(String file) {
		String name = file.toLowerCase(java.util.Locale.ROOT).endsWith(END) ? file.substring(0, file.length() - END.length()) : file;
		List<String> parts = List.of(name.split("/", -1));
		if (parts.size() > DEEP || name.length() > 200) return null;
		for (String part : parts) {
			// Windows drops dots and spaces at an end, so the file would be another than the one asked for.
			if (part.isBlank() || part.startsWith(".") || part.endsWith(".") || !part.strip().equals(part) || part.chars().anyMatch(c -> c < 32 || c == 127 || "<>:\"\\|?*".indexOf(c) >= 0)) return null;
			String device = part.split("\\.")[0].strip().toLowerCase(java.util.Locale.ROOT);
			if (DEVICES.contains(device) || device.matches("(com|lpt)[0-9\u00b9\u00b2\u00b3]")) return null;
		}
		return name + END;
	}

	/** Writes it whole or not at all. {@code name} is one that {@link #name} gave. */
	public static void store(CompoundTag root, Path folder, String name, boolean overwrite) throws IOException {
		Path to = folder.resolve(name);
		Files.createDirectories(folder);
		// Before a folder is made in it: a link in there may lead out.
		Path there = to.getParent();
		while (!Files.exists(there)) there = there.getParent();
		if (!there.toRealPath().startsWith(folder.toRealPath())) throw new ScriptError("NotAllowed", "\"" + name + "\" leads out of the schematics folder");
		if (!overwrite && Files.exists(to)) throw taken(name);
		Files.createDirectories(to.getParent());
		Path part = Files.createTempFile(to.getParent(), "saving", ".tmp");
		try {
			NbtIo.writeCompressed(root, part);
			if (overwrite) Files.move(part, to, StandardCopyOption.REPLACE_EXISTING);
			else Files.move(part, to);
		} catch (FileAlreadyExistsException e) {
			throw taken(name);
		} finally {
			Files.deleteIfExists(part);
		}
	}

	private static ScriptError taken(String name) {
		return new ScriptError("Refused", "there is already a schematic \"" + name + "\"; { overwrite: true } replaces it");
	}
}
