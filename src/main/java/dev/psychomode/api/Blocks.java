package dev.psychomode.api;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import dev.psychomode.act.Items;
import dev.psychomode.act.Names;
import dev.psychomode.act.Placing;
import dev.psychomode.engine.ScriptError;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;

import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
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

	/** Adds what a block is, by the names it has everywhere: {@code block} is its id, {@code state} that with its properties. */
	static Map<String, Object> put(Map<String, Object> to, BlockState s) {
		to.put("block", id(s));
		to.put("state", text(s));
		return to;
	}

	static BlockStateParser.BlockResult parse(String text) {
		try {
			return BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, text, false);
		} catch (CommandSyntaxException e) {
			// This says more about a name or a property that there is not.
			matching(text);
			throw new ScriptError("TypeError", "\"" + text + "\" is no block: " + e.getMessage());
		}
	}

	private static final Map<String, BlockStateParser.BlockResult> PARSED = new HashMap<>();

	static Placing.Want want(BlockPos pos, String text) {
		BlockStateParser.BlockResult r = PARSED.computeIfAbsent(text, Blocks::parse);
		return new Placing.Want(pos, r.blockState(), r.properties().keySet());
	}

	private static final Map<String, Predicate<BlockState>> KNOWN = new HashMap<>();

	/**
	 * Matches blocks by id, {@code #tag}, {@code *} pattern, each also with {@code [property=value]}; or any of a list. An
	 * id, a property or a value that no block has is an error, as nothing would ever match it and nobody would know why.
	 * Each text is looked up once, as scripts ask again and again.
	 */
	static Predicate<BlockState> matching(Object what) {
		if (what instanceof List<?> many) {
			List<Predicate<BlockState>> each = many.stream().map(Blocks::matching).toList();
			return s -> each.stream().anyMatch(m -> m.test(s));
		}
		if (!(what instanceof String text)) throw new ScriptError("TypeError", "expected a block such as \"oak_log\", \"#logs\" or \"wheat[age=7]\"");
		Predicate<BlockState> known = KNOWN.get(text);
		if (known != null) return known;
		if (KNOWN.size() > 5000) KNOWN.clear();
		KNOWN.put(text, known = one(text));
		return known;
	}

	private static Predicate<BlockState> one(String text) {
		int bracket = text.indexOf('[');
		String id = bracket < 0 ? text : text.substring(0, bracket);
		boolean tagged = id.startsWith("#");
		Predicate<String> name = tagged ? null : Items.pattern(id);
		// Which blocks a tag has is the server's to say, so they are not looked at here.
		List<Block> blocks = tagged ? List.of() : id.contains("*") ? BuiltInRegistries.BLOCK.stream().filter(b -> name.test(id(b.defaultBlockState()))).toList() : List.of(named(id));
		Predicate<BlockState> properties = s -> true;
		if (bracket >= 0) {
			for (String pair : text.substring(bracket + 1).replace("]", "").split(",")) {
				String[] kv = pair.split("=", 2);
				if (kv.length != 2) throw new ScriptError("TypeError", "\"" + text + "\" should be such as \"wheat[age=7]\"");
				String property = kv[0].trim(), value = kv[1].trim();
				if (!blocks.isEmpty()) check(id, blocks, property, value);
				Predicate<BlockState> before = properties;
				properties = s -> before.test(s) && value.equals(value(s, property));
			}
		}
		Predicate<BlockState> rest = properties;
		if (tagged) {
			var tag = TagKey.create(Registries.BLOCK, Identifier.parse(id.substring(1)));
			return s -> s.is(tag) && rest.test(s);
		}
		if (!id.contains("*")) {
			Block block = blocks.getFirst();
			return bracket < 0 ? s -> s.getBlock() == block : s -> s.getBlock() == block && rest.test(s);
		}
		return s -> name.test(id(s)) && rest.test(s);
	}

	private static Block named(String name) {
		Identifier id = Identifier.tryParse(name);
		Block block = id == null ? null : BuiltInRegistries.BLOCK.getOptional(id).orElse(null);
		if (block != null) return block;
		Block of = id != null && BuiltInRegistries.ITEM.getOptional(id).orElse(null) instanceof BlockItem b ? b.getBlock() : null;
		throw new ScriptError("TypeError", "\"" + name + "\" is no block" + (of != null ? " but an item; its block is \"" + id(of.defaultBlockState()) + "\""
			: Names.hint(name, BuiltInRegistries.BLOCK.keySet().stream().map(Items::shorten))));
	}

	/** Whether any of the blocks has the property with that value. */
	private static void check(String name, List<Block> blocks, String property, String value) {
		TreeSet<String> properties = new TreeSet<>();
		LinkedHashSet<String> values = new LinkedHashSet<>();
		for (Block b : blocks) {
			for (Property<?> p : b.getStateDefinition().getProperties()) {
				properties.add(p.getName());
				if (p.getName().equals(property)) values.addAll(values(p));
			}
		}
		if (values.contains(value)) return;
		throw new ScriptError("TypeError", values.isEmpty() ? "\"" + name + "\" has no property \"" + property + "\"" + (properties.isEmpty() ? "" : "; it has " + String.join(", ", properties))
			: "\"" + property + "\" of \"" + name + "\" is never \"" + value + "\" but " + String.join(", ", values));
	}

	private static <T extends Comparable<T>> List<String> values(Property<T> p) {
		return p.getPossibleValues().stream().map(p::getName).toList();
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
