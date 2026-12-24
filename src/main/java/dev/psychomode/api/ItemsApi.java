package dev.psychomode.api;

import dev.psychomode.act.Items;
import dev.psychomode.act.CraftPlan;
import dev.psychomode.act.Menus;
import dev.psychomode.act.Recipes;
import dev.psychomode.engine.ScriptError;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.protocol.game.ServerboundEditBookPacket;
import net.minecraft.resources.Identifier;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.AbstractFurnaceMenu;
import net.minecraft.world.inventory.AnvilMenu;
import net.minecraft.world.inventory.BrewingStandMenu;
import net.minecraft.world.inventory.EnchantmentMenu;
import net.minecraft.world.inventory.StonecutterMenu;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.equipment.Equippable;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.inventory.InventoryMenu;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.ItemEnchantments;
import net.minecraft.world.item.trading.MerchantOffer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Predicate;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

/** {@code inventory} and {@code container}. */
final class ItemsApi {
	private ItemsApi() {}

	private static List<Object> items(int from, int to) {
		LocalPlayer p = player();
		List<Object> out = new ArrayList<>();
		for (int i = from; i <= to; i++) {
			ItemStack s = p.getInventory().getItem(i);
			if (s.isEmpty()) continue;
			Map<String, Object> item = item(s);
			item.put("slot", i);
			out.add(item);
		}
		return out;
	}

	static void register() {
		now("inventory.items", a -> items(0, 35));
		now("inventory.worn", a -> items(36, 40));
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
			int only = a.get(0) instanceof Number n ? n.intValue() : -1;
			Predicate<ItemStack> what = only >= 0 ? s -> !s.isEmpty() : Items.matching(a.name(0));
			int left = (int) a.num(1, Integer.MAX_VALUE), dropped = 0;
			for (int i = Math.max(0, only); i <= (only < 0 ? 35 : Math.min(only, 40)) && left > 0; i++) {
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
		now("inventory.plan", ItemsApi::plan);

		now("inventory.wear", ItemsApi::wear);
		now("inventory.about", ItemsApi::about);
		now("inventory.read", ItemsApi::read);
		now("inventory.write", ItemsApi::write);
		now("inventory.create", a -> {
			LocalPlayer p = player();
			if (!p.hasInfiniteMaterials()) throw new ScriptError("only in creative mode");
			ItemStack s = a.has(1) ? new ItemStack(named(a.text(1)), (int) a.num(2, 1)) : ItemStack.EMPTY;
			int slot = menuSlot(a, (int) a.num(0));
			p.inventoryMenu.getSlot(slot).setByPlayer(s);
			Minecraft.getInstance().gameMode.handleCreativeModeItemAdd(s, slot);
			return null;
		});

		now("container.state", a -> container(player()));
		later("container.take", a -> transfer(a, true, -1));
		later("container.put", a -> transfer(a, false, (int) a.options(2, "slot").num("slot", -1)));
		now("container.rename", a -> {
			for (var w : opened().children()) {
				if (!(w instanceof EditBox name) || !(player().containerMenu instanceof AnvilMenu)) continue;
				name.setValue(a.text(0));
				return null;
			}
			throw new ScriptError("NoMenu", "no anvil is open");
		});
		later("container.trade", a -> PlayerApi.start(a, new Menus.Trade((int) a.num(0), (int) a.num(1, 1))));
		now("container.click", a -> {
			LocalPlayer p = player();
			int slot = (int) a.num(0);
			if (slot < 0 || slot >= p.containerMenu.slots.size()) throw a.bad(0, "a slot from 0 to " + (p.containerMenu.slots.size() - 1));
			Args.Options o = a.options(1, "button", "mode");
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
			if (p.containerMenu != p.inventoryMenu) Menus.close(p);
			return null;
		});
	}

	private static Screen opened() {
		Screen s = Minecraft.getInstance().gui.screen();
		if (s == null) throw new ScriptError("NoMenu", "no menu is open");
		return s;
	}

	/** Of an item, or out of one slot: of the menu when taking, of the inventory when putting. */
	private static Object transfer(Args a, boolean take, int into) {
		int from = -1;
		if (a.get(0) instanceof Number n) {
			LocalPlayer p = player();
			from = n.intValue();
			if (!take) {
				int own = from;
				from = p.containerMenu.slots.stream().filter(s -> s.container == p.getInventory() && s.getContainerSlot() == own).mapToInt(s -> s.index).findFirst().orElseThrow(() -> a.bad(0, "an item, or a slot from 0 to 35"));
			}
		}
		return PlayerApi.start(a, new Menus.Transfer(from >= 0 ? s -> !s.isEmpty() : Items.matching(a.name(0)), from, (int) a.num(1, Integer.MAX_VALUE), take, into));
	}

	private static Object wear(Args a) {
		LocalPlayer p = ownMenu();
		int from = a.get(0) instanceof Number n ? n.intValue() : Items.find(p, Items.matching(a.name(0)));
		if (from < 0) throw new ScriptError("NoItem", "no " + a.get(0) + " in the inventory");
		Equippable where = p.getInventory().getItem(from).get(DataComponents.EQUIPPABLE);
		int to = where == null ? -1 : switch (where.slot()) {
			case FEET -> 36;
			case LEGS -> 37;
			case CHEST -> 38;
			case HEAD -> 39;
			case OFFHAND -> 40;
			default -> -1;
		};
		if (to < 0) throw new ScriptError("TypeError", "that can't be worn");
		if (from == to) return null;
		for (int slot : new int[] {from, to, from}) {
			if (slot != to && p.inventoryMenu.getCarried().isEmpty() && !p.inventoryMenu.getSlot(menuSlot(a, slot)).hasItem()) continue;
			Minecraft.getInstance().gameMode.handleContainerInput(p.inventoryMenu.containerId, menuSlot(a, slot), 0, ContainerInput.PICKUP, p);
		}
		return null;
	}

	private static Object about(Args a) {
		Item item = named(a.text(0));
		ItemStack s = new ItemStack(item);
		Map<String, Object> out = map("id", Items.id(s), "name", s.getHoverName().getString(), "stack", s.getMaxStackSize());
		if (s.isDamageableItem()) out.put("durability", s.getMaxDamage());
		var food = s.get(DataComponents.FOOD);
		if (food != null) out.put("food", food.nutrition());
		if (s.has(DataComponents.COOKING_FUEL)) out.put("fuel", true);
		if (item instanceof BlockItem b) out.put("block", Blocks.id(b.getBlock().defaultBlockState()));
		var worn = s.get(DataComponents.EQUIPPABLE);
		if (worn != null) out.put("worn", worn.slot().getName());
		out.put("tags", item.builtInRegistryHolder().tags().map(t -> Items.shorten(t.location())).toList());
		return out;
	}

	private static Item named(String id) {
		Identifier key = Identifier.tryParse(id);
		return key == null ? unknown(id) : BuiltInRegistries.ITEM.getOptional(key).orElseGet(() -> unknown(id));
	}

	private static Item unknown(String id) {
		throw new ScriptError("NoItem", "there is no item " + id);
	}

	private static Object read(Args a) {
		ItemStack s = player().getInventory().getItem((int) a.num(0));
		var written = s.get(DataComponents.WRITTEN_BOOK_CONTENT);
		if (written != null) return map("title", written.title().raw(), "author", written.author(), "pages", written.pages().stream().map(p -> p.raw().getString()).toList());
		var draft = s.get(DataComponents.WRITABLE_BOOK_CONTENT);
		return draft == null ? null : map("title", null, "author", null, "pages", draft.getPages(false).toList());
	}

	private static Object write(Args a) {
		LocalPlayer p = player();
		int slot = (int) a.num(0);
		if (!p.getInventory().getItem(slot).has(DataComponents.WRITABLE_BOOK_CONTENT)) throw new ScriptError("NoItem", "there is no book and quill in slot " + slot);
		if (slot > 8 && slot != 40) throw a.bad(0, "a hotbar slot, or 40 for the other hand");
		if (!(a.get(1) instanceof List<?> pages) || pages.size() > 100 || pages.stream().anyMatch(t -> t.toString().length() > 1024)) throw a.bad(1, "at most 100 pages of 1024 letters");
		p.connection.send(new ServerboundEditBookPacket(slot, pages.stream().map(String::valueOf).toList(), a.has(2) ? Optional.of(a.text(2)) : Optional.empty()));
		return null;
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
		var potion = s.get(DataComponents.POTION_CONTENTS);
		if (potion != null && potion.potion().isPresent()) out.put("potion", Blocks.shorten(potion.potion().get().getRegisteredName()));
		var box = s.get(DataComponents.CONTAINER);
		var bundle = s.get(DataComponents.BUNDLE_CONTENTS);
		if (box != null && s.getMaxStackSize() == 1) out.put("contents", box.nonEmptyItemCopyStream().map(ItemsApi::item).toList());
		else if (bundle != null) out.put("contents", bundle.itemCopies().map(ItemsApi::item).toList());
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
		out.put("script", dev.psychomode.Psychomode.body().ownMenu(p));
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
		switch (menu) {
			case AbstractFurnaceMenu m -> {
				out.put("burning", m.isLit());
				out.put("progress", m.getBurnProgress());
			}
			case BrewingStandMenu m -> {
				out.put("fuel", m.getFuel());
				out.put("progress", m.getBrewingTicks() == 0 ? 0 : 1 - m.getBrewingTicks() / 400.0);
			}
			case AnvilMenu m -> out.put("cost", m.getCost());
			case EnchantmentMenu m -> {
				List<Object> choices = new ArrayList<>();
				for (int i = 0; i < 3; i++) {
					var enchantment = p.registryAccess().lookupOrThrow(Registries.ENCHANTMENT).get(m.enchantClue[i]);
					choices.add(map("cost", m.costs[i], "enchantment", m.costs[i] > 0 && enchantment.isPresent() ? Blocks.shorten(enchantment.get().getRegisteredName()) : null, "level", Math.max(0, m.levelClue[i])));
				}
				out.put("choices", choices);
			}
			case StonecutterMenu m -> {
				var context = net.minecraft.world.item.crafting.display.SlotDisplayContext.fromLevel(p.level());
				out.put("choices", m.getVisibleRecipes().entries().stream().map(e -> Items.id(e.recipe().optionDisplay().resolveForFirstStack(context))).toList());
			}
			default -> {}
		}
		return out;
	}

	private static Object recipes(LocalPlayer p, Predicate<ItemStack> what) {
		return Recipes.find(p, what).stream().map(r -> map("id", Items.id(r.result()), "count", r.result().getCount(), "at", r.at(), "ticks", r.ticks(),
			"ingredients", Recipes.needs(r).stream().map(n -> map("any", n.any(), "count", n.count())).toList())).toList();
	}

	private static Object plan(Args a) {
		LocalPlayer p = player();
		Args.Options o = a.options(1, "have", "at");
		Map<String, Integer> have = new HashMap<>();
		if (o.get("have") instanceof Map<?, ?> given) {
			given.forEach((id, n) -> have.put(id.toString(), ((Number) n).intValue()));
		} else {
			for (int i = 0; i < 36; i++) {
				ItemStack s = p.getInventory().getItem(i);
				if (!s.isEmpty()) have.merge(Items.id(s), s.getCount(), Integer::sum);
			}
		}
		if (!(a.get(0) instanceof Map<?, ?> wanted)) throw a.bad(0, "items with their counts, such as { torch: 16 }");
		List<String> at = o.get("at") instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.of("crafting_table", "furnace");
		Map<String, List<CraftPlan.Recipe>> book = Recipes.book(p);
		CraftPlan plan = new CraftPlan(id -> book.getOrDefault(id, List.of()), at, have);
		wanted.forEach((id, n) -> {
			if (!(n instanceof Number count)) throw a.bad(0, "items with their counts, such as { torch: 16 }");
			if (count.intValue() > 0) plan.make(id.toString(), count.intValue());
		});
		return map("steps", plan.steps().stream().map(s -> map("id", s.recipe().id(), "count", s.count(), "at", s.recipe().at(), "ticks", s.recipe().ticks() * s.count() / s.recipe().count(), "uses", s.uses())).toList(),
			"missing", plan.missing(), "left", plan.left());
	}
}
