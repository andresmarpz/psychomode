package dev.psychomode;

import dev.psychomode.api.Litematic;
import dev.psychomode.engine.ScriptError;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.LongArrayTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Random;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

class LitematicTest {
	private static final int[] PALETTES = {1, 2, 3, 4, 5, 7, 8, 9, 15, 16, 17, 31, 32, 33, 63, 64, 65, 127, 128, 129, 255, 256, 257, 1023, 1024, 1025, 4097};

	@TempDir
	Path dir;

	private static ListTag palette(int size) {
		ListTag out = new ListTag();
		for (int i = 0; i < size; i++) {
			CompoundTag state = new CompoundTag();
			state.putString("Name", i == 0 ? "minecraft:air" : "test:block_" + i);
			out.add(state);
		}
		return out;
	}

	private static CompoundTag file(BlockPos at, int w, int h, int d, int palette, int[] cells) {
		return Litematic.file("a", new Litematic.Origin(at, "minecraft:overworld"), w, h, d, palette(palette), cells, 0, new ListTag(), new ListTag(), 5141, 1);
	}

	private static CompoundTag region(CompoundTag root) {
		return root.getCompoundOrEmpty("Regions").getCompoundOrEmpty("a");
	}

	/** Any small area, with every size of palette around the powers of two, comes back from the disk as it was. */
	@Test
	void whatIsSavedIsReadBack() throws IOException {
		Random random = new Random(26);
		for (int round = 0; round < 10; round++) {
			for (int palette : PALETTES) {
				int w = 1 + random.nextInt(9), h = 1 + random.nextInt(9), d = 1 + random.nextInt(9);
				int[] cells = random.ints(w * h * d, 0, palette).toArray();
				// The largest number has all bits that a cell can have.
				cells[random.nextInt(cells.length)] = palette - 1;
				BlockPos at = new BlockPos(random.nextInt(-30_000_000, 30_000_000), random.nextInt(-64, 320), random.nextInt(-30_000_000, 30_000_000));
				Litematic.store(file(at, w, h, d, palette, cells), dir, "a.litematic", true);
				CompoundTag root = NbtIo.readCompressed(dir.resolve("a.litematic"), NbtAccounter.unlimitedHeap());
				String what = w + " x " + h + " x " + d + " of " + palette;
				assertArrayEquals(cells, Litematic.cells(region(root)), what);
				assertEquals(new Litematic.Box(0, 0, 0, w, h, d), Litematic.box(region(root)), what);
				assertEquals(new Litematic.Origin(at, "minecraft:overworld"), Litematic.origin(root), what);
				assertEquals(palette, region(root).getListOrEmpty("BlockStatePalette").size());
			}
		}
	}

	/** Reckoned by hand: 13 cells of 5 bits are 65, so the last one lies in two longs. */
	@Test
	void aCellMayLieInTwoLongs() {
		int[] cells = new int[13];
		cells[0] = 1;
		cells[12] = 0b10001;
		assertArrayEquals(new long[] {1L | 1L << 60, 1L}, Litematic.pack(cells, 18));
	}

	@Test
	void aCellHasTwoBitsAtLeastAndNoMoreThanItNeeds() {
		assertEquals(List.of(2, 2, 2, 2, 3, 3, 4, 4, 5, 8, 9), Stream.of(1, 2, 3, 4, 5, 8, 9, 16, 17, 256, 257).map(Litematic::bits).toList());
	}

	/** Other programs may write a region from its far corner. */
	@Test
	void aNegativeSizeReachesBackFromThePosition() {
		CompoundTag region = region(file(BlockPos.ZERO, 3, 2, 4, 5, new int[24]));
		CompoundTag at = region.getCompoundOrEmpty("Position"), size = region.getCompoundOrEmpty("Size");
		at.putInt("x", 10);
		at.putInt("y", -5);
		at.putInt("z", -7);
		size.putInt("x", -3);
		size.putInt("z", -4);
		assertEquals(new Litematic.Box(8, -5, -10, 3, 2, 4), Litematic.box(region));
		assertEquals(24, Litematic.cells(region).length);
	}

	@Test
	void aDamagedFileIsAnErrorAndNoCrash() {
		CompoundTag cut = region(file(BlockPos.ZERO, 3, 3, 3, 5, new int[27]));
		cut.put("BlockStates", new LongArrayTag(new long[1]));
		assertEquals("NoFile", assertThrows(ScriptError.class, () -> Litematic.cells(cut)).name);

		int[] cells = new int[27];
		cells[13] = 6;
		assertEquals("NoFile", assertThrows(ScriptError.class, () -> Litematic.cells(region(file(BlockPos.ZERO, 3, 3, 3, 5, cells)))).name);

		for (int size : new int[] {Integer.MAX_VALUE, Integer.MIN_VALUE, 1 << 22}) {
			CompoundTag huge = region(file(BlockPos.ZERO, size, size, size, 5, new int[27]));
			assertEquals("NoFile", assertThrows(ScriptError.class, () -> Litematic.cells(huge)).name);
		}
	}

	/** Such as every file that Litematica has written, also one of ours that it saved again. */
	@Test
	void aFileThatDoesNotSayWhereItStoodSaysNothing() {
		CompoundTag root = file(new BlockPos(1, 2, 3), 1, 1, 1, 1, new int[1]);
		root.remove("Psychomode");
		assertNull(Litematic.origin(root));
		root = file(new BlockPos(1, 2, 3), 1, 1, 1, 1, new int[1]);
		root.getCompoundOrEmpty("Psychomode").getCompoundOrEmpty("Origin").remove("y");
		assertNull(Litematic.origin(root));
	}

	@Test
	void namesStayInTheFolder() {
		assertEquals("house.litematic", Litematic.name("house"));
		assertEquals("town/My house 2.litematic", Litematic.name("town/My house 2.litematic"));
		assertEquals("v1.2.litematic", Litematic.name("v1.2"));
		assertEquals("a.nbt.litematic", Litematic.name("a.nbt"));
		for (String bad : List.of("", " ", "/a", "a/", "a//b", "..", "../a", "a/../../b", "a/..", ".", "./a", ".hidden", "a\\b", "..\\a", "C:/a", "C:a", "a:b", "a.", "a ", " a", "a?", "a\nb", "a\0b", "con", "NUL.txt", "a/aux", "com1", "LPT\u00b9",
			".litematic", "a/b/c/d/e/f", "a".repeat(201))) {
			assertNull(Litematic.name(bad), "\"" + bad + "\"");
		}
	}

	@Test
	void nothingIsReplacedUnlessAskedTo() throws IOException {
		CompoundTag one = file(BlockPos.ZERO, 1, 1, 1, 2, new int[] {1}), other = file(BlockPos.ZERO, 1, 1, 1, 3, new int[] {2});
		Litematic.store(one, dir, "town/a.litematic", false);
		byte[] before = Files.readAllBytes(dir.resolve("town/a.litematic"));
		assertEquals("Refused", assertThrows(ScriptError.class, () -> Litematic.store(other, dir, "town/a.litematic", false)).name);
		assertArrayEquals(before, Files.readAllBytes(dir.resolve("town/a.litematic")));
		Litematic.store(other, dir, "town/a.litematic", true);
		assertArrayEquals(new int[] {2}, Litematic.cells(region(NbtIo.readCompressed(dir.resolve("town/a.litematic"), NbtAccounter.unlimitedHeap()))));
		try (Stream<Path> all = Files.list(dir.resolve("town"))) {
			assertEquals(1, all.count(), "what it wrote on the way is gone");
		}
	}

	/** A junction needs no rights on Windows, a link does elsewhere none either. */
	@Test
	void aLinkDoesNotLeadOut() throws Exception {
		Path folder = Files.createDirectory(dir.resolve("schematics")), out = Files.createDirectory(dir.resolve("out")), link = folder.resolve("link");
		if (System.getProperty("os.name").startsWith("Windows")) assertEquals(0, new ProcessBuilder("cmd", "/c", "mklink", "/J", link.toString(), out.toString()).start().waitFor());
		else Files.createSymbolicLink(link, out);
		CompoundTag file = file(BlockPos.ZERO, 1, 1, 1, 1, new int[1]);
		assertEquals("NotAllowed", assertThrows(ScriptError.class, () -> Litematic.store(file, folder, "link/a.litematic", true)).name);
		assertEquals("NotAllowed", assertThrows(ScriptError.class, () -> Litematic.store(file, folder, "link/new/a.litematic", true)).name);
		try (Stream<Path> all = Files.list(out)) {
			assertEquals(0, all.count());
		}
		Files.delete(link);
	}
}
