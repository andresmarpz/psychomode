package dev.psychomode;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeSet;

/** The settings, kept in {@code config/psychomode.json}. */
public final class Config {
	public enum Corner { TOP_RIGHT, TOP_LEFT, BOTTOM_RIGHT, BOTTOM_LEFT }

	public boolean overlay = true;
	public Corner corner = Corner.TOP_RIGHT;
	/** How eagerly the camera turns: about 3 divided by this is the time of a turn, in seconds. */
	public float cameraSpeed = 24;
	public int placesPerSecond = 8;
	/** Movement keys take the controls back from scripts. */
	public boolean takeover = true;
	public boolean agents = true;
	/** What happens in the game may start an agent, which costs a turn of its model each time. */
	public boolean wake = false;
	/** Scripts that ask for it may use everything a mod can. */
	public boolean internals = false;
	public int agentPort = 25599;
	/** Scripts started when a world is entered. */
	public TreeSet<String> autostart = new TreeSet<>();
	/** The options chosen for each script. */
	public Map<String, Map<String, Object>> params = new LinkedHashMap<>();

	/** The hash of each bundled script as it was written, to know which ones the player has changed. */
	public Map<String, String> installed = new LinkedHashMap<>();
	/** What the player was told that a key of the mod does too, by its name. */
	public Map<String, String> clashes = new LinkedHashMap<>();
	/** Whether the player was told which key opens the panel. */
	public boolean greeted = false;

	/** Whether they know the panel: they were told, or chose something there before there was that message. */
	public boolean knowsPanel() {
		return greeted || !params.isEmpty() || !autostart.isEmpty();
	}

	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static Config current;

	private static Path file() {
		return FabricLoader.getInstance().getConfigDir().resolve("psychomode.json");
	}

	public static Config get() {
		if (current == null) current = load();
		return current;
	}

	private static Config load() {
		return read(file());
	}

	/** The defaults when there is none, or none that can be read: that one is kept beside it, as the next save replaces it. */
	public static Config read(Path file) {
		try {
			if (Files.exists(file)) {
				Config c = GSON.fromJson(Files.readString(file), Config.class);
				if (c != null) {
					if (c.corner == null) c.corner = Corner.TOP_RIGHT;
					if (c.autostart == null) c.autostart = new TreeSet<>();
					if (c.params == null) c.params = new LinkedHashMap<>();
					if (c.installed == null) c.installed = new LinkedHashMap<>();
					if (c.clashes == null) c.clashes = new LinkedHashMap<>();
					c.cameraSpeed = Math.clamp(c.cameraSpeed, 4, 60);
					c.placesPerSecond = Math.clamp(c.placesPerSecond, 1, 20);
					return c;
				}
			}
		} catch (IOException | RuntimeException e) {
			LoggerFactory.getLogger("Psychomode").warn("the settings could not be read; using the defaults, and keeping them as {}.damaged", file.getFileName(), e);
			try {
				Files.copy(file, file.resolveSibling(file.getFileName() + ".damaged"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
			} catch (IOException again) {
				LoggerFactory.getLogger("Psychomode").warn("they could not be kept", again);
			}
		}
		return new Config();
	}

	public void save() {
		try {
			Files.createDirectories(file().getParent());
			Path part = file().resolveSibling("psychomode.json.part");
			Files.writeString(part, GSON.toJson(this));
			Files.move(part, file(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			Psychomode.LOG.warn("the settings could not be saved", e);
		}
	}
}
