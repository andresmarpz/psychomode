package dev.psychomode.act;

import dev.psychomode.engine.ScriptError;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponentType;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.tags.TagKey;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.ItemEnchantments;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/** Finding items in the inventory and holding them. */
public final class Items {
	private Items() {}

	/** Components that only say which of a kind a thing is, and that recipes are there to take or to copy. */
	private static final Set<DataComponentType<?>> ORDINARY = Set.of(DataComponents.POTION_CONTENTS, DataComponents.FIREWORKS,
		DataComponents.FIREWORK_EXPLOSION, DataComponents.DYED_COLOR, DataComponents.BASE_COLOR, DataComponents.BANNER_PATTERNS,
		DataComponents.MAP_ID, DataComponents.WRITTEN_BOOK_CONTENT);

	/**
	 * Why crafting and furnaces leave this stack alone, or null when it may be used up. All that uses items up asks here.
	 * The game's recipe book only spares damaged, enchanted and named ones.
	 */
	public static String kept(ItemStack s) {
		if (s.has(DataComponents.CUSTOM_NAME)) return "named";
		if (s.isEnchanted() || !s.getOrDefault(DataComponents.STORED_ENCHANTMENTS, ItemEnchantments.EMPTY).isEmpty()) return "enchanted";
		if (s.isDamaged()) return "damaged";
		var box = s.get(DataComponents.CONTAINER);
		var bundle = s.get(DataComponents.BUNDLE_CONTENTS);
		if (box != null && box.nonEmptyItemCopyStream().findAny().isPresent() || bundle != null && !bundle.isEmpty()) return "filled";
		// Lore, a server's own data and the like. What the item has by itself is not in the patch.
		if (!s.getComponentsPatch().forget(ORDINARY::contains).isEmpty()) return "marked";
		return null;
	}

	public static String id(ItemStack s) {
		return shorten(BuiltInRegistries.ITEM.getKey(s.getItem()));
	}

	/** {@code minecraft:} is left out everywhere, as in the game's own commands. */
	public static String shorten(Identifier id) {
		return id.getNamespace().equals("minecraft") ? id.getPath() : id.toString();
	}

	private static final Map<String, Predicate<ItemStack>> KNOWN = new HashMap<>();

	/**
	 * An item by id, {@code #tag} or {@code *} pattern; or any of a list. An id that no item has is an error, as nothing
	 * would ever match it and nobody would know why. Each text is looked up once.
	 */
	public static Predicate<ItemStack> matching(Object what) {
		if (what instanceof List<?> many) {
			List<Predicate<ItemStack>> each = many.stream().map(Items::matching).toList();
			return s -> each.stream().anyMatch(m -> m.test(s));
		}
		if (!(what instanceof String name)) throw new ScriptError("TypeError", "expected an item such as \"oak_log\", \"#logs\" or \"*_sword\"");
		Predicate<ItemStack> known = KNOWN.get(name);
		if (known != null) return known;
		if (KNOWN.size() > 5000) KNOWN.clear();
		KNOWN.put(name, known = one(name));
		return known;
	}

	private static Predicate<ItemStack> one(String name) {
		if (name.startsWith("#")) {
			var tag = TagKey.create(Registries.ITEM, Identifier.parse(name.substring(1)));
			return s -> s.is(tag);
		}
		if (!name.contains("*")) {
			Item item = named(name);
			return s -> !s.isEmpty() && s.getItem() == item;
		}
		Predicate<String> text = pattern(name);
		return s -> !s.isEmpty() && text.test(id(s));
	}

	/** The item with this id, also one of a mod; or an error that says what may have been meant. */
	public static Item named(String name) {
		Identifier id = Identifier.tryParse(name);
		Item item = id == null ? null : BuiltInRegistries.ITEM.getOptional(id).orElse(null);
		if (item != null) return item;
		Item of = id == null ? net.minecraft.world.item.Items.AIR : BuiltInRegistries.BLOCK.getOptional(id).map(Block::asItem).orElse(net.minecraft.world.item.Items.AIR);
		throw new ScriptError("TypeError", "\"" + name + "\" is no item" + (of != net.minecraft.world.item.Items.AIR ? " but a block; its item is \"" + shorten(BuiltInRegistries.ITEM.getKey(of)) + "\""
			: Names.hint(name, BuiltInRegistries.ITEM.keySet().stream().map(Items::shorten))));
	}

	/** Matches ids, with {@code *} for any run of characters. */
	public static Predicate<String> pattern(String name) {
		String plain = name.startsWith("minecraft:") ? name.substring(10) : name;
		if (!plain.contains("*")) return plain::equals;
		var regex = java.util.regex.Pattern.compile(java.util.Arrays.stream(plain.split("\\*", -1)).map(java.util.regex.Pattern::quote).collect(java.util.stream.Collectors.joining(".*")));
		return s -> regex.matcher(s).matches();
	}

	public static int find(LocalPlayer p, Predicate<ItemStack> what) {
		Inventory inv = p.getInventory();
		if (what.test(inv.getSelectedItem())) return inv.getSelectedSlot();
		for (int i = 0; i < Inventory.INVENTORY_SIZE; i++) if (what.test(inv.getItem(i))) return i;
		return -1;
	}

	/** Puts an inventory slot in the main hand, through the hotbar as a player would. */
	public static void hold(LocalPlayer p, int slot) {
		if (slot < 0) throw new ScriptError("NoItem", "what it needs is not in the inventory");
		Inventory inv = p.getInventory();
		if (Inventory.isHotbarSlot(slot)) {
			if (inv.getSelectedSlot() != slot) inv.setSelectedSlot(slot);
			return;
		}
		if (p.containerMenu != p.inventoryMenu) throw new ScriptError("a menu is open, so nothing can move to the hotbar");
		int to = inv.getSuitableHotbarSlot();
		Minecraft.getInstance().gameMode.handleContainerInput(p.inventoryMenu.containerId, slot, to, ContainerInput.SWAP, p);
		inv.setSelectedSlot(to);
	}

	public static void hold(LocalPlayer p, Object what) {
		int slot = find(p, matching(what));
		if (slot < 0) throw new ScriptError("NoItem", "no " + what + " in the inventory");
		hold(p, slot);
	}

	/** The slot that breaks a block fastest, and the ticks it takes. */
	public record Tool(int slot, double ticks) {}

	public static Tool bestTool(LocalPlayer p, BlockState state, BlockPos pos, boolean mustDrop) {
		float hardness = state.getDestroySpeed(p.level(), pos);
		if (hardness < 0) return new Tool(-1, Double.POSITIVE_INFINITY);
		if (hardness == 0 || p.hasInfiniteMaterials()) return new Tool(p.getInventory().getSelectedSlot(), 1);
		Tool best = null;
		Inventory inv = p.getInventory();
		int selected = inv.getSelectedSlot();
		for (int k = -1; k < Inventory.INVENTORY_SIZE; k++) {
			int i = k < 0 ? selected : k;
			ItemStack s = inv.getItem(i);
			if (k >= 0 && s.isEmpty()) continue;
			// A tool about to break is spared.
			if (s.isDamageableItem() && s.getMaxDamage() - s.getDamageValue() <= 2) continue;
			boolean drops = !state.requiresCorrectToolForDrops() || s.isCorrectToolForDrops(state);
			if (mustDrop && !drops) continue;
			double speed = s.getDestroySpeed(state);
			if (speed > 1) speed += efficiency(s);
			double ticks = Math.ceil(hardness * (drops ? 30 : 100) / speed);
			if (best == null || ticks < best.ticks - 0.5) best = new Tool(i, ticks);
		}
		return best;
	}

	private static double efficiency(ItemStack s) {
		for (var e : s.getEnchantments().entrySet()) {
			if (e.getKey().is(net.minecraft.world.item.enchantment.Enchantments.EFFICIENCY)) return e.getIntValue() * e.getIntValue() + 1;
		}
		return 0;
	}
}
