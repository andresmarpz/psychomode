package dev.psychomode.plugin;

/**
 * How another mod gives scripts more to use. It names a class with this interface in its {@code fabric.mod.json}:
 *
 * <pre>
 * "entrypoints": { "psychomode": ["com.example.MyScripts"] }
 * </pre>
 *
 * and documents what it adds in a file {@code psychomode.d.ts} at the top of its jar. That becomes a part of the
 * {@code api.d.ts} which editors and AI agents read. The class is made once, when the game has started, and only when
 * Psychomode is installed, so the mod works without it too.
 */
public interface ScriptPlugin {
	void register(Registry registry);
}
