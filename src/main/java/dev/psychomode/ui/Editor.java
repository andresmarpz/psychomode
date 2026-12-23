package dev.psychomode.ui;

import com.mojang.blaze3d.Blaze3D;
import dev.psychomode.Psychomode;

import java.io.IOException;
import java.lang.foreign.Arena;
import java.lang.foreign.FunctionDescriptor;
import java.lang.foreign.Linker;
import java.lang.foreign.MemorySegment;
import java.lang.foreign.SymbolLookup;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Locale;
import java.util.stream.Stream;

import static java.lang.foreign.ValueLayout.ADDRESS;
import static java.lang.foreign.ValueLayout.JAVA_INT;

/**
 * Opens a script to be edited. To a computer without a code editor {@code .ts} is a kind of video, so there the system's
 * own text editor takes it.
 */
public final class Editor {
	private Editor() {}

	static void open(Path file) {
		String os = System.getProperty("os.name").toLowerCase(Locale.ROOT);
		try {
			if (os.startsWith("windows") && !edits()) new ProcessBuilder("notepad.exe", file.toString()).start();
			else if (os.startsWith("mac")) new ProcessBuilder("open", "-t", file.toString()).start();
			else Blaze3D.openPath(file);
		} catch (IOException e) {
			Psychomode.LOG.warn("{} can't be opened", file, e);
		}
	}

	/** Whether Windows opens scripts with a program that is not there for videos. */
	private static boolean edits() {
		String program = program(".ts");
		return !program.isEmpty() && Stream.of(".mp4", ".m2ts", ".mpg").noneMatch(video -> program.equalsIgnoreCase(program(video)));
	}

	/** The program that Windows opens files of a kind with, or an empty text when it has none or would ask. */
	public static String program(String extension) {
		try (Arena arena = Arena.ofConfined()) {
			var query = Linker.nativeLinker().downcallHandle(SymbolLookup.libraryLookup("shlwapi.dll", arena).findOrThrow("AssocQueryStringW"),
				FunctionDescriptor.of(JAVA_INT, JAVA_INT, JAVA_INT, ADDRESS, ADDRESS, ADDRESS, ADDRESS));
			int size = 1024, ignoreUnknown = 0x400, executable = 2;
			MemorySegment out = arena.allocate(size * 2L, 2), length = arena.allocateFrom(JAVA_INT, size);
			int failed = (int) query.invokeExact(ignoreUnknown, executable, arena.allocateFrom(extension, StandardCharsets.UTF_16LE), MemorySegment.NULL, out, length);
			return failed != 0 ? "" : out.getString(0, StandardCharsets.UTF_16LE);
		} catch (Throwable t) {
			Psychomode.LOG.debug("Windows does not say what opens {}", extension, t);
			return "";
		}
	}
}
