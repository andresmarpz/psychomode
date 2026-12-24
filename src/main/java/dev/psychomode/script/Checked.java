package dev.psychomode.script;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Supplier;

/**
 * What the type checker said of code, so that the same code needs no second check. It holds as long as no file in the
 * scripts folder has changed, as the code may import any of them, and the API is described there too. For any thread.
 */
public final class Checked {
	private static final int MOST = 50;

	private record Code(String file, String code, String args) {}

	private record Said(Map<Path, String> files, String errors) {}

	private final Path dir;
	private final Map<Code, Said> said = new LinkedHashMap<>(16, 0.75f, true) {
		@Override
		protected boolean removeEldestEntry(Map.Entry<Code, Said> eldest) {
			return size() > MOST;
		}
	};

	public Checked(Path dir) {
		this.dir = dir;
	}

	/** @param check gives the errors, or null when it could not check, which is not kept */
	public String errors(String file, String code, String args, Supplier<String> check) {
		Code key = new Code(file, code, args);
		// Before the check: what changes during it counts as changed.
		Map<Path, String> files = files();
		synchronized (said) {
			Said before = said.get(key);
			if (before != null && files != null && before.files.equals(files)) return before.errors;
		}
		String errors = check.get();
		if (errors != null && files != null) synchronized (said) {
			said.put(key, new Said(files, errors));
		}
		return errors;
	}

	/** Each file with its time and size, or null when they can't be read. */
	private Map<Path, String> files() {
		Map<Path, String> out = new HashMap<>();
		try {
			Files.walkFileTree(dir, new SimpleFileVisitor<>() {
				@Override
				public FileVisitResult visitFile(Path file, BasicFileAttributes a) {
					out.put(file, a.lastModifiedTime().toString() + " " + a.size());
					return FileVisitResult.CONTINUE;
				}
			});
			return out;
		} catch (IOException e) {
			return null;
		}
	}
}
