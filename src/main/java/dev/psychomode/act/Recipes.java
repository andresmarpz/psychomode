package dev.psychomode.act;

import com.google.gson.JsonParser;
import com.mojang.serialization.JsonOps;
import dev.psychomode.Psychomode;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.gui.screens.recipebook.RecipeCollection;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.RegistryAccess;
import net.minecraft.core.component.DataComponents;
import net.minecraft.util.context.ContextMap;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.crafting.display.FurnaceRecipeDisplay;
import net.minecraft.world.item.crafting.display.RecipeDisplay;
import net.minecraft.world.item.crafting.display.RecipeDisplayEntry;
import net.minecraft.world.item.crafting.display.ShapedCraftingRecipeDisplay;
import net.minecraft.world.item.crafting.display.ShapelessCraftingRecipeDisplay;
import net.minecraft.world.item.crafting.display.SlotDisplay;
import net.minecraft.world.item.crafting.display.SlotDisplayContext;
import net.minecraft.world.item.crafting.display.SmithingRecipeDisplay;
import net.minecraft.world.item.crafting.display.StonecutterRecipeDisplay;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.Predicate;
import java.util.stream.Stream;

/**
 * All recipes there are: those the server's recipe book has taught the player, and those in the files of the game and
 * its mods, which a player could look up elsewhere. A server with other recipes refuses the ones it does not have.
 */
public final class Recipes {
	private Recipes() {}

	/**
	 * @param cells  what lies in each cell of the grid, or in each slot of the block it is made at; empty for nothing
	 * @param known  the recipe book's entry, when the player has learned it
	 */
	public record Recipe(ItemStack result, String at, int ticks, int width, List<Set<Item>> cells, RecipeDisplayEntry known) {}

	private static RegistryAccess of;
	private static CompletableFuture<Map<Item, List<Recipe>>> files;

	/** Reads the files on another thread, once for each server, as the tags in them are the server's. */
	public static void load(LocalPlayer p) {
		RegistryAccess registries = p.registryAccess();
		if (of == registries) return;
		of = registries;
		ContextMap context = SlotDisplayContext.fromLevel(p.level());
		files = CompletableFuture.supplyAsync(() -> read(registries, context));
	}

	private static Map<Item, List<Recipe>> read(RegistryAccess registries, ContextMap context) {
		var ops = registries.createSerializationContext(JsonOps.INSTANCE);
		Map<Item, List<Recipe>> out = new IdentityHashMap<>();
		int bad = 0;
		for (Path file : files()) {
			try {
				var recipe = net.minecraft.world.item.crafting.Recipe.DIRECT_CODEC.parse(ops, JsonParser.parseString(Files.readString(file))).result();
				if (recipe.isEmpty()) {
					bad++;
					continue;
				}
				for (RecipeDisplay d : recipe.get().display()) add(out, d, context, null);
			} catch (IOException | RuntimeException e) {
				bad++;
			}
		}
		if (bad > 0) Psychomode.LOG.info("{} recipes could not be read", bad);
		return out;
	}

	private static List<Path> files() {
		List<Path> out = new ArrayList<>();
		for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
			for (Path root : mod.getRootPaths()) {
				Path data = root.resolve("data");
				if (!Files.isDirectory(data)) continue;
				try (Stream<Path> spaces = Files.list(data)) {
					for (Path space : spaces.toList()) {
						if (!Files.isDirectory(space.resolve("recipe"))) continue;
						try (Stream<Path> all = Files.walk(space.resolve("recipe"))) {
							all.filter(f -> f.toString().endsWith(".json")).sorted().forEach(out::add);
						}
					}
				} catch (IOException | UncheckedIOException e) {
					Psychomode.LOG.warn("the recipes of {} can't be listed", mod.getMetadata().getId(), e);
				}
			}
		}
		return out;
	}

	private static void add(Map<Item, List<Recipe>> out, RecipeDisplay d, ContextMap context, RecipeDisplayEntry known) {
		ItemStack result = d.result().resolveForFirstStack(context);
		if (result.isEmpty()) return;
		Recipe r = switch (d) {
			case ShapedCraftingRecipeDisplay s -> new Recipe(result, s.width() > 2 || s.height() > 2 ? "crafting_table" : null, 0, s.width(), cells(s.ingredients(), context), known);
			case ShapelessCraftingRecipeDisplay s -> new Recipe(result, s.ingredients().size() > 4 ? "crafting_table" : null, 0, s.ingredients().size() > 4 ? 3 : 2, cells(s.ingredients(), context), known);
			case FurnaceRecipeDisplay s -> new Recipe(result, dev.psychomode.act.Items.id(s.craftingStation().resolveForFirstStack(context)), s.duration(), 1, cells(List.of(s.ingredient()), context), known);
			case StonecutterRecipeDisplay s -> new Recipe(result, "stonecutter", 0, 1, cells(List.of(s.input()), context), known);
			case SmithingRecipeDisplay s -> new Recipe(result, "smithing_table", 0, 3, cells(List.of(s.template(), s.base(), s.addition()), context), known);
			default -> null;
		};
		if (r == null || r.cells.stream().allMatch(Set::isEmpty)) return;
		List<Recipe> all = out.computeIfAbsent(result.getItem(), k -> new ArrayList<>());
		for (int i = 0; i < all.size(); i++) {
			Recipe o = all.get(i);
			if (o.width != r.width || o.result.getCount() != r.result.getCount() || !java.util.Objects.equals(o.at, r.at) || !o.cells.equals(r.cells)) continue;
			if (known != null) all.set(i, r);
			return;
		}
		all.add(r);
	}

	private static List<Set<Item>> cells(List<SlotDisplay> in, ContextMap context) {
		List<Set<Item>> out = new ArrayList<>(in.size());
		for (SlotDisplay slot : in) {
			Set<Item> any = new LinkedHashSet<>();
			for (ItemStack s : slot.resolveForStacks(context)) if (!s.isEmpty()) any.add(s.getItem());
			out.add(any);
		}
		return out;
	}

	/** The recipes for the items that match, those the player has learned with their entry of the book. */
	public static List<Recipe> find(LocalPlayer p, Predicate<ItemStack> what) {
		load(p);
		ContextMap context = SlotDisplayContext.fromLevel(p.level());
		Map<Item, List<Recipe>> found = new java.util.LinkedHashMap<>();
		files.join().forEach((item, all) -> {
			List<Recipe> fit = all.stream().filter(r -> what.test(r.result)).toList();
			if (!fit.isEmpty()) found.put(item, new ArrayList<>(fit));
		});
		for (RecipeCollection c : p.getRecipeBook().getCollections()) {
			for (RecipeDisplayEntry e : c.getRecipes()) if (what.test(e.display().result().resolveForFirstStack(context))) add(found, e.display(), context, e);
		}
		return found.values().stream().flatMap(List::stream).toList();
	}

	private static Map<String, List<CraftPlan.Recipe>> book;
	private static Object bookOf;
	private static int learned;

	/** The recipes by the names of the items they make, for a plan. */
	public static Map<String, List<CraftPlan.Recipe>> book(LocalPlayer p) {
		load(p);
		int known = p.getRecipeBook().getCollections().stream().mapToInt(c -> c.getRecipes().size()).sum();
		if (book != null && bookOf == files && learned == known) return book;
		bookOf = files;
		learned = known;
		Map<String, List<CraftPlan.Recipe>> out = book = new HashMap<>();
		for (Recipe r : find(p, s -> true)) {
			String id = dev.psychomode.act.Items.id(r.result);
			Set<String> gear = new java.util.HashSet<>(), all = new java.util.HashSet<>();
			for (Set<Item> cell : r.cells) {
				for (Item i : cell) {
					all.add(dev.psychomode.act.Items.id(new ItemStack(i)));
					if (i.components().has(DataComponents.MAX_DAMAGE) || i.components().has(DataComponents.EQUIPPABLE) && r.at != null && r.at.equals("furnace")) gear.add(dev.psychomode.act.Items.id(new ItemStack(i)));
				}
			}
			out.computeIfAbsent(id, k -> new ArrayList<>()).add(new CraftPlan.Recipe(id, r.result.getCount(), r.at, r.ticks, CraftPlan.odd(all, gear::contains), needs(r)));
		}
		return out;
	}

	/** What a recipe takes; the same ingredient in several cells is one with a count. */
	public static List<CraftPlan.Need> needs(Recipe r) {
		Map<Set<Item>, Integer> count = new java.util.LinkedHashMap<>();
		for (Set<Item> cell : r.cells) if (!cell.isEmpty()) count.merge(cell, 1, Integer::sum);
		List<CraftPlan.Need> out = new ArrayList<>();
		count.forEach((any, n) -> out.add(new CraftPlan.Need(any.stream().map(i -> dev.psychomode.act.Items.id(new ItemStack(i))).toList(), n)));
		return out;
	}

	/**
	 * Which item goes in each cell to make {@code sets} at once, from what of the inventory may be used up; null when it
	 * is not enough. The item there is most of comes first.
	 */
	static List<Item> assign(LocalPlayer p, Recipe r, int sets) {
		return assign(p, r, sets, false);
	}

	private static List<Item> assign(LocalPlayer p, Recipe r, int sets, boolean all) {
		Map<Item, Integer> have = new IdentityHashMap<>();
		for (int i = 0; i < 36; i++) {
			ItemStack s = p.getInventory().getItem(i);
			if (!s.isEmpty() && (all || dev.psychomode.act.Items.kept(s) == null)) have.merge(s.getItem(), s.getCount(), Integer::sum);
		}
		List<Item> out = new ArrayList<>(Collections.nCopies(r.cells.size(), Items.AIR));
		// Cells with fewer choices first, so that nobody takes what only they can use.
		List<Integer> order = new ArrayList<>();
		for (int i = 0; i < r.cells.size(); i++) if (!r.cells.get(i).isEmpty()) order.add(i);
		order.sort(java.util.Comparator.comparingInt(i -> r.cells.get(i).size()));
		for (int i : order) {
			Item best = null;
			for (Item o : r.cells.get(i)) if (have.getOrDefault(o, 0) >= sets && o.getDefaultMaxStackSize() >= sets && (best == null || have.get(o) > have.get(best))) best = o;
			if (best == null) return null;
			have.merge(best, -sets, Integer::sum);
			out.set(i, best);
		}
		return out;
	}

	/** When there is not enough for any of these but for what is spared: which item that is, and why. Else null. */
	static String spared(LocalPlayer p, List<Recipe> recipes) {
		for (Recipe r : recipes) {
			List<Item> with = assign(p, r, 1, true);
			if (with == null) continue;
			for (Item item : with) {
				String why = null;
				int usable = 0;
				for (int i = 0; i < 36; i++) {
					ItemStack s = p.getInventory().getItem(i);
					if (s.getItem() != item) continue;
					String kept = dev.psychomode.act.Items.kept(s);
					if (kept == null) usable += s.getCount();
					else why = kept;
				}
				if (why == null || usable >= Collections.frequency(with, item)) continue;
				String id = dev.psychomode.act.Items.id(new ItemStack(item));
				return usable == 0 ? "the only " + id + " is " + why : "not enough " + id + " beside the " + why + " one";
			}
		}
		return null;
	}

	/**
	 * Whether the recipe book's click could use up a stack that is spared: the server takes the first that is neither
	 * damaged, enchanted nor named, also out of the grid. Then it has to be laid by hand.
	 */
	static boolean bookMayTake(LocalPlayer p, Recipe r) {
		java.util.function.Predicate<ItemStack> wrong = s -> !s.isEmpty() && net.minecraft.world.entity.player.Inventory.isUsableForCrafting(s)
			&& dev.psychomode.act.Items.kept(s) != null && r.cells.stream().anyMatch(cell -> cell.contains(s.getItem()));
		for (int i = 0; i < 36; i++) if (wrong.test(p.getInventory().getItem(i))) return true;
		return p.containerMenu instanceof net.minecraft.world.inventory.AbstractCraftingMenu m && m.getInputGridSlots().stream().anyMatch(s -> wrong.test(s.getItem()));
	}
}
