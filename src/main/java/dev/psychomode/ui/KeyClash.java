package dev.psychomode.ui;

import dev.psychomode.Psychomode;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * What else a key does. Minecraft says nothing when two mods chose the same key and the player changed neither, and
 * knows nothing of the keys of MiniHUD, Litematica and the others that keep theirs in MaLiLib.
 */
public final class KeyClash {
	private KeyClash() {}

	public static List<String> of(KeyMapping key) {
		if (key.isUnbound()) return List.of();
		Set<String> out = new LinkedHashSet<>();
		for (KeyMapping other : Minecraft.getInstance().options.keyMappings) {
			// Those for debugging do something only together with F3.
			if (other != key && other.same(key) && other.getCategory() != KeyMapping.Category.DEBUG) out.add(Component.translatable(other.getName()).getString());
		}
		if (FabricLoader.getInstance().isModLoaded("malilib")) {
			try {
				malilib(key, out);
			} catch (ReflectiveOperationException | LinkageError | RuntimeException e) {
				Psychomode.LOG.debug("the keys of MaLiLib can't be read", e);
			}
		}
		return new ArrayList<>(out);
	}

	/** Only keys that do something by themselves, not those pressed together with others. */
	private static void malilib(KeyMapping key, Set<String> out) throws ReflectiveOperationException {
		String root = "fi.dy.masa.malilib.";
		Class<?> hotkey = Class.forName(root + "hotkeys.IHotkey"), category = Class.forName(root + "hotkeys.KeybindCategory");
		Object manager = Class.forName(root + "event.InputEventHandler").getMethod("getKeybindManager").invoke(null);
		Method matches = Class.forName(root + "hotkeys.KeybindMulti").getMethod("hotkeyMatchesKeybind", hotkey, KeyMapping.class);
		Method name = hotkey.getMethod("getPrettyName"), mod = category.getMethod("getModName"), hotkeys = category.getMethod("getHotkeys");
		for (Object c : (List<?>) Class.forName(root + "hotkeys.IKeybindManager").getMethod("getKeybindCategories").invoke(manager)) {
			for (Object h : (List<?>) hotkeys.invoke(c)) {
				if (!(boolean) matches.invoke(null, h, key)) continue;
				String by = String.valueOf(mod.invoke(c)), does = String.valueOf(name.invoke(h));
				out.add(does.startsWith(by) ? does : by + ": " + does);
			}
		}
	}
}
