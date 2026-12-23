package dev.psychomode.api;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import dev.psychomode.act.Items;
import dev.psychomode.act.Placing;
import dev.psychomode.engine.ScriptError;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.TagKey;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** Blocks as text and back. */
final class Blocks {
	private Blocks() {}

	static String id(BlockState s) {
		return Items.shorten(BuiltInRegistries.BLOCK.getKey(s.getBlock()));
	}

	static String shorten(String id) {
		return id.startsWith("minecraft:") ? id.substring(10) : id;
	}

	/** {@code oak_stairs[facing=east,half=bottom]} */
	static String text(BlockState s) {
		return shorten(BlockStateParser.serialize(s));
	}

	static BlockStateParser.BlockResult parse(String text) {
		try {
			return BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, text, false);
		} catch (CommandSyntaxException e) {
			throw new ScriptError("TypeError", "\"" + text + "\" is no block: " + e.getMessage());
		}
	}

	private static final Map<String, BlockStateParser.BlockResult> PARSED = new HashMap<>();

	static Placing.Want want(BlockPos pos, String text) {
		BlockStateParser.BlockResult r = PARSED.computeIfAbsent(text, Blocks::parse);
		return new Placing.Want(pos, r.blockState(), r.properties().keySet());
	}

	/** Matches blocks by id, {@code #tag}, {@code *} pattern, each also with {@code [property=value]}; or any of a list. */
	static Predicate<BlockState> matching(Object what) {
		if (what instanceof List<?> many) {
			List<Predicate<BlockState>> each = many.stream().map(Blocks::matching).toList();
			return s -> each.stream().anyMatch(m -> m.test(s));
		}
		String text = (String) what;
		int bracket = text.indexOf('[');
		Predicate<BlockState> properties = s -> true;
		if (bracket >= 0) {
			for (String pair : text.substring(bracket + 1).replace("]", "").split(",")) {
				String[] kv = pair.split("=", 2);
				if (kv.length != 2) throw new ScriptError("TypeError", "\"" + text + "\" should be such as \"wheat[age=7]\"");
				Predicate<BlockState> before = properties;
				properties = s -> before.test(s) && kv[1].trim().equals(value(s, kv[0].trim()));
			}
			text = text.substring(0, bracket);
		}
		Predicate<BlockState> rest = properties;
		if (text.startsWith("#")) {
			var tag = TagKey.create(Registries.BLOCK, Identifier.parse(text.substring(1)));
			return s -> s.is(tag) && rest.test(s);
		}
		Predicate<String> name = Items.pattern(text);
		return s -> name.test(id(s)) && rest.test(s);
	}

	private static String value(BlockState s, String property) {
		for (Property<?> p : s.getProperties()) if (p.getName().equals(property)) return name(s, p);
		return null;
	}

	static <T extends Comparable<T>> String name(BlockState s, Property<T> p) {
		return p.getName(s.getValue(p));
	}

	/** Ores may only be found by looking at them, like anybody has to. */
	static boolean ore(BlockState s) {
		String id = id(s);
		return id.endsWith("_ore") || id.equals("ancient_debris") || id.startsWith("raw_") || id.equals("budding_amethyst");
	}
}
