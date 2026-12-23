package dev.psychomode.api;

import dev.psychomode.act.Items;
import dev.psychomode.act.Menus;
import dev.psychomode.engine.ScriptError;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.recipebook.RecipeCollection;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.util.context.ContextMap;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.inventory.InventoryMenu;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.display.FurnaceRecipeDisplay;
import net.minecraft.world.item.crafting.display.RecipeDisplay;
import net.minecraft.world.item.crafting.display.RecipeDisplayEntry;
import net.minecraft.world.item.crafting.display.ShapedCraftingRecipeDisplay;
import net.minecraft.world.item.crafting.display.ShapelessCraftingRecipeDisplay;
import net.minecraft.world.item.crafting.display.SlotDisplay;
import net.minecraft.world.item.crafting.display.SlotDisplayContext;
import net.minecraft.world.item.crafting.display.StonecutterRecipeDisplay;
import net.minecraft.world.item.enchantment.ItemEnchantments;
import net.minecraft.world.item.trading.MerchantOffer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code inventory} and {@code container}. */
final class ItemsApi {
	private ItemsApi() {}

	static void register() {
		now("inventory.items", a -> {
			LocalPlayer p = player();
			List<Object> out = new ArrayList<>();
			for (int i = 0; i <= 40; i++) {
				ItemStack s = p.getInventory().getItem(i);
				if (s.isEmpty()) continue;
				Map<String, Object> item = item(s);
				item.put("slot", i);
				out.add(item);
			}
			return out;
		});
		now("inventory.count", a -> {
			Predicate<ItemStack> what = Items.matching(a.name(0));
			LocalPlayer p = player();
			int n = 0;
			for (int i = 0; i < 36; i++) {
				ItemStack s = p.getInventory().getItem(i);
				if (what.test(s)) n += s.getCount();
			}
			return n;
		});
		now("inventory.free", a -> {
			LocalPlayer p = player();
			int n = 0;
			for (int i = 0; i < 36; i++) if (p.getInventory().getItem(i).isEmpty()) n++;
			return n;
		});
		now("inventory.swap", a -> {
			LocalPlayer p = ownMenu();
			int to = (int) a.num(1);
			if (to != 40 && (to < 0 || to > 8)) throw a.bad(1, "a hotbar slot from 0 to 8, or 40 for the other hand");
			Minecraft.getInstance().gameMode.handleContainerInput(p.inventoryMenu.containerId, menuSlot(a, (int) a.num(0)), to, ContainerInput.SWAP, p);
			return null;
		});
		now("inventory.drop", a -> {
			LocalPlayer p = ownMenu();
			Predicate<ItemStack> what = Items.matching(a.name(0));
			int left = (int) a.num(1, Integer.MAX_VALUE), dropped = 0;
			for (int i = 0; i < 36 && left > 0; i++) {
				ItemStack s = p.getInventory().getItem(i);
				if (!what.test(s)) continue;
				int n = Math.min(left, s.getCount());
				boolean all = n == s.getCount();
				for (int k = 0; k < (all ? 1 : n); k++) {
					Minecraft.getInstance().gameMode.handleContainerInput(p.inventoryMenu.containerId, menuSlot(a, i), all ? 1 : 0, ContainerInput.THROW, p);
				}
				left -= n;
				dropped += n;
			}
			return dropped;
		});
		later("inventory.craft", a -> PlayerApi.start(a, new Menus.Craft(a.name(0), (int) a.num(1, 1))));
		now("inventory.recipes", a -> recipes(player(), Items.matching(a.name(0))));

		now("container.state", a -> container(player()));
		later("container.take", a -> PlayerApi.start(a, new Menus.Transfer(Items.matching(a.name(0)), (int) a.num(1, Integer.MAX_VALUE), true, -1)));
		later("container.put", a -> PlayerApi.start(a, new Menus.Transfer(Items.matching(a.name(0)), (int) a.num(1, Integer.MAX_VALUE), false, (int) a.options(2).num("slot", -1))));
		later("container.trade", a -> PlayerApi.start(a, new Menus.Trade((int) a.num(0), (int) a.num(1, 1))));
		now("container.click", a -> {
			LocalPlayer p = player();
			int slot = (int) a.num(0);
			if (slot < 0 || slot >= p.containerMenu.slots.size()) throw a.bad(0, "a slot from 0 to " + (p.containerMenu.slots.size() - 1));
			Args.Options o = a.options(1);
			ContainerInput how;
			try {
				how = ContainerInput.valueOf(o.text("mode", "pickup").toUpperCase(Locale.ROOT));
			} catch (IllegalArgumentException e) {
				throw new ScriptError("TypeError", "container.click: mode must be pickup, quick_move, swap, throw or pickup_all");
			}
			Minecraft.getInstance().gameMode.handleContainerInput(p.containerMenu.containerId, slot, (int) o.num("button", 0), how, p);
			return null;
		});
		now("container.button", a -> {
			Minecraft.getInstance().gameMode.handleInventoryButtonClick(player().containerMenu.containerId, (int) a.num(0));
			return null;
		});
		now("container.close", a -> {
			LocalPlayer p = player();
			if (p.containerMenu != p.inventoryMenu) p.closeContainer();
			return null;
		});
	}

	/** The player, whose inventory can be clicked because no other menu is open. */
	private static LocalPlayer ownMenu() {
		LocalPlayer p = player();
		if (p.containerMenu != p.inventoryMenu) throw new ScriptError("a menu is open; call container.close() first");
		return p;
	}

	private static int menuSlot(Args a, int slot) {
		if (slot >= 0 && slot < 9) return InventoryMenu.USE_ROW_SLOT_START + slot;
		if (slot >= 9 && slot < 36) return slot;
		// 36 is the boots and 39 the helmet, which the menu has the other way round.
		if (slot >= 36 && slot < 40) return 8 - (slot - 36);
		if (slot == 40) return InventoryMenu.SHIELD_SLOT;
		throw a.bad(0, "a slot from 0 to 40");
	}

	static Map<String, Object> item(ItemStack s) {
		if (s.isEmpty()) return null;
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("id", Items.id(s));
		out.put("count", s.getCount());
		if (s.isDamageableItem()) out.put("durability", s.getMaxDamage() - s.getDamageValue());
		var name = s.get(DataComponents.CUSTOM_NAME);
		if (name != null) out.put("name", name.getString());
		Map<String, Object> enchantments = new LinkedHashMap<>();
		for (var type : List.of(DataComponents.ENCHANTMENTS, DataComponents.STORED_ENCHANTMENTS)) {
			for (var e : s.getOrDefault(type, ItemEnchantments.EMPTY).entrySet()) enchantments.put(Blocks.shorten(e.getKey().getRegisteredName()), e.getIntValue());
		}
		if (!enchantments.isEmpty()) out.put("enchantments", enchantments);
		return out;
	}

	private static Object container(LocalPlayer p) {
		AbstractContainerMenu menu = p.containerMenu;
		if (menu == p.inventoryMenu) return null;
		Map<String, Object> out = map("type", "other");
		try {
			out.put("type", Items.shorten(BuiltInRegistries.MENU.getKey(menu.getType())));
		} catch (UnsupportedOperationException e) {
			// A horse's inventory has no type.
		}
		Screen screen = Minecraft.getInstance().gui.screen();
		out.put("title", screen == null ? "" : screen.getTitle().getString());
		List<Object> slots = new ArrayList<>();
		int size = 0;
		for (Slot slot : menu.slots) {
			if (slot.container == p.getInventory()) continue;
			size++;
			if (!slot.hasItem()) continue;
			Map<String, Object> item = item(slot.getItem());
			item.put("slot", slot.index);
			slots.add(item);
		}
		out.put("size", size);
		out.put("items", slots);
		if (menu instanceof MerchantMenu m) {
			List<Object> trades = new ArrayList<>();
			for (MerchantOffer o : m.getOffers()) {
				trades.add(map("index", trades.size(), "cost", item(o.getCostA()), "cost2", item(o.getCostB()), "result", item(o.getResult()),
					"uses", o.getUses(), "maxUses", o.getMaxUses(), "soldOut", o.isOutOfStock()));
			}
			out.put("trades", trades);
			out.put("level", m.getTraderLevel());
			out.put("xp", m.getTraderXp());
		}
		return out;
	}

	private static Object recipes(LocalPlayer p, Predicate<ItemStack> what) {
		ContextMap context = SlotDisplayContext.fromLevel(p.level());
		List<Object> out = new ArrayList<>();
		for (RecipeCollection c : p.getRecipeBook().getCollections()) {
			for (RecipeDisplayEntry e : c.getRecipes()) {
				RecipeDisplay d = e.display();
				ItemStack result = d.result().resolveForFirstStack(context);
				if (!what.test(result)) continue;
				List<SlotDisplay> in = List.of();
				String type = "other";
				boolean table = false;
				switch (d) {
					case ShapedCraftingRecipeDisplay s -> {
						in = s.ingredients();
						type = "crafting";
						table = Math.max(s.width(), s.height()) > 2;
					}
					case ShapelessCraftingRecipeDisplay s -> {
						in = s.ingredients();
						type = "crafting";
						table = in.size() > 4;
					}
					case FurnaceRecipeDisplay s -> {
						in = List.of(s.ingredient());
						type = "smelting";
					}
					case StonecutterRecipeDisplay s -> {
						in = List.of(s.input());
						type = "stonecutting";
					}
					default -> {}
				}
				// The same ingredient several times is one with a count.
				Map<Set<String>, Integer> needs = new LinkedHashMap<>();
				for (SlotDisplay slot : in) {
					Set<String> any = new LinkedHashSet<>();
					for (ItemStack s : slot.resolveForStacks(context)) if (!s.isEmpty() && any.size() < 24) any.add(Items.id(s));
					if (!any.isEmpty()) needs.merge(any, 1, Integer::sum);
				}
				List<Object> ingredients = new ArrayList<>();
				needs.forEach((any, n) -> ingredients.add(map("any", any, "count", n)));
				out.add(map("id", Items.id(result), "count", result.getCount(), "type", type, "table", table, "ingredients", ingredients));
			}
		}
		return out;
	}
}
