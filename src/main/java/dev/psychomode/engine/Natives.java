package dev.psychomode.engine;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/** The parts of the jar that are built for one system: the script engine, and the program that agents start. */
public final class Natives {
	private Natives() {}

	private static final String OS = System.getProperty("os.name").toLowerCase(Locale.ROOT);
	private static final String ARCH = System.getProperty("os.arch").toLowerCase(Locale.ROOT);
	private static final boolean WINDOWS = OS.startsWith("windows");
	private static final boolean MAC = OS.startsWith("mac");

	/** The folder of this computer's in the jar, as {@code build.gradle} names it. */
	public static final String PLATFORM = (WINDOWS ? "windows" : MAC ? "macos" : "linux") + "-" + (ARCH.equals("aarch64") || ARCH.equals("arm64") ? "aarch64" : "x86_64");
	public static final String ENGINE = WINDOWS ? "psychomode.dll" : MAC ? "libpsychomode.dylib" : "libpsychomode.so";
	public static final String PROXY = WINDOWS ? "psychomode-mcp.exe" : "psychomode-mcp";

	public static byte[] read(String file) throws IOException {
		try (InputStream in = Natives.class.getResourceAsStream("/natives/" + PLATFORM + "/" + file)) {
			if (in == null) throw new IOException("this Psychomode jar has no " + file + " for " + PLATFORM);
			return in.readAllBytes();
		}
	}
}
