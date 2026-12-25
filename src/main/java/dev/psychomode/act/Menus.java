package dev.psychomode.act;

import dev.psychomode.engine.ScriptError;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.network.protocol.game.ServerboundSelectTradePacket;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.AbstractFurnaceMenu;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.inventory.CraftingMenu;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Blocks;

import java.util.List;
import java.util.function.Predicate;

/** Moving items about in menus, a click or a few per tick. */
public final class Menus {
	private Menus() {}

	/**
	 * Closes the menu that is open. What is on the cursor goes to a slot first, an own one if there is room: the game would
	 * drop it beside a full inventory.
	 */
	public static void close(LocalPlayer p) {
		AbstractContainerMenu menu = p.containerMenu;
		for (boolean own : new boolean[] {true, false}) {
			for (Slot s : menu.slots) {
				ItemStack held = menu.getCarried(), there = s.getItem();
				if (held.isEmpty()) break;
				if (s.container == p.getInventory() != own || !s.mayPlace(held)) continue;
				if (there.isEmpty() || ItemStack.isSameItemSameComponents(there, held) && there.getCount() < Math.min(there.getMaxStackSize(), s.getMaxStackSize(there))) InMenu.click(p, s.index, 0, ContainerInput.PICKUP);
			}
		}
		p.closeContainer();
	}

	private abstract static class InMenu extends Action {
		/** Ticks after which a server that does not answer is given up. */
		static final int LATE = 1200;

		InMenu() {
			super(HANDS);
		}

		static void click(LocalPlayer p, int slot, int button, ContainerInput how) {
			MC.gameMode.handleContainerInput(p.containerMenu.containerId, slot, button, how, p);
		}

		static boolean own(LocalPlayer p, Slot s) {
			return s.container == p.getInventory();
		}

		static int count(LocalPlayer p, Predicate<ItemStack> what) {
			int n = 0;
			for (int i = 0; i < 36; i++) {
				ItemStack s = p.getInventory().getItem(i);
				if (what.test(s)) n += s.getCount();
			}
			return n;
		}

		/** An own slot with room for a stack: a started one first. */
		static int room(LocalPlayer p, ItemStack s) {
			int empty = -1;
			for (Slot slot : p.containerMenu.slots) {
				if (!own(p, slot) || !slot.mayPlace(s)) continue;
				ItemStack there = slot.getItem();
				if (there.isEmpty()) {
					if (empty < 0) empty = slot.index;
				} else if (ItemStack.isSameItemSameComponents(there, s) && there.getCount() + s.getCount() <= there.getMaxStackSize()) {
					return slot.index;
				}
			}
			return empty;
		}
	}

	/**
	 * Moves items between the open container and the inventory. What the client shows after a click is its own guess. When
	 * somebody else changes the container meanwhile, the server sends what it had before the click, and the stack seems to
	 * be back. So with others about it waits for the server at the end, and goes by what the inventory gained or lost.
	 */
	public static final class Transfer extends InMenu {
		/** Two players at one chest are at most so far apart. */
		private static final double NEAR = 10;
		private final Predicate<ItemStack> what;
		private final int from;
		private final boolean take;
		private final int into;
		private final int goal;
		private int left;
		private int moved;
		/** What the inventory had at first, and what it should have after the last click. */
		private int first = -1;
		private int expected;
		private boolean unsure;
		/** Since when it waits for the server, or -1. */
		private int waits = -1;
		private int since;
		private boolean clicked;

		/** @param from only out of this slot of the menu, or -1 */
		public Transfer(Predicate<ItemStack> what, int from, int count, boolean take, int into) {
			this.what = what;
			this.from = from;
			this.goal = count;
			this.left = count;
			this.take = take;
			this.into = into;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			AbstractContainerMenu menu = p.containerMenu;
			value = moved;
			if (menu == p.inventoryMenu) {
				if (age == 0) throw new ScriptError("NoMenu", "no container is open");
				return true;
			}
			int has = count(p, what);
			if (first < 0) first = expected = has;
			if (waits >= 0) {
				if (!Server.answered(since) && age < waits + LATE) return false;
				waits = -1;
				unsure = false;
				expected = has;
				// What was picked up from the ground meanwhile does not count.
				moved = Math.max(0, Math.min(moved, take ? has - first : first - has));
				left = goal - moved;
				value = moved;
			}
			if (has != expected) unsure = true;
			if (unsure) return settle();
			if (left <= 0 || !menu.getCarried().isEmpty()) return finish(p);
			// What goes into a furnace by name is used up there. A slot by its number is the script's own choice.
			boolean burns = !take && from < 0 && menu instanceof AbstractFurnaceMenu;
			for (Slot slot : menu.slots) {
				if (own(p, slot) == take || !slot.hasItem() || !slot.mayPickup(p) || !what.test(slot.getItem()) || slot.index == into || from >= 0 && slot.index != from) continue;
				if (burns && Items.kept(slot.getItem()) != null) continue;
				int had = slot.getItem().getCount();
				int went = had <= left && into < 0 ? whole(p, slot, had) : part(p, slot, had);
				if (went <= 0) continue;
				moved += went;
				left -= went;
				since = Server.now();
				clicked = true;
				expected = count(p, what);
				return false;
			}
			return finish(p);
		}

		private boolean settle() {
			waits = age;
			return false;
		}

		/** With somebody near who may have it open too, only once the server has told of the last clicks. */
		private boolean finish(LocalPlayer p) {
			if (!clicked || p.level().players().stream().noneMatch(o -> o != p && !o.isSpectator() && o.distanceToSqr(p) < NEAR * NEAR)) return true;
			clicked = false;
			return settle();
		}

		private int whole(LocalPlayer p, Slot slot, int had) {
			click(p, slot.index, 0, ContainerInput.QUICK_MOVE);
			return had - slot.getItem().getCount();
		}

		/** Picks the stack up, puts some down one by one, and the rest back. */
		private int part(LocalPlayer p, Slot from, int had) {
			ItemStack stack = from.getItem().copy();
			Slot to = null;
			for (Slot s : p.containerMenu.slots) {
				if (into >= 0 ? s.index != into : own(p, s) != take || !s.mayPlace(stack)) continue;
				ItemStack there = s.getItem();
				if (there.isEmpty() || ItemStack.isSameItemSameComponents(there, stack) && there.getCount() < Math.min(there.getMaxStackSize(), s.getMaxStackSize(there))) {
					if (to == null || !there.isEmpty()) to = s;
					if (!there.isEmpty()) break;
				}
			}
			if (to == null) return 0;
			int before = to.getItem().getCount();
			click(p, from.index, 0, ContainerInput.PICKUP);
			if (had <= left) click(p, to.index, 0, ContainerInput.PICKUP);
			else for (int i = 0; i < left && !p.containerMenu.getCarried().isEmpty(); i++) click(p, to.index, 1, ContainerInput.PICKUP);
			if (!p.containerMenu.getCarried().isEmpty()) click(p, from.index, 0, ContainerInput.PICKUP);
			return to.getItem().getCount() - before;
		}
	}

	/** Buys from the trader whose menu is open. */
	public static final class Trade extends InMenu {
		private final int index;
		private final int times;
		private int done;
		private int asked = -1;

		public Trade(int index, int times) {
			this.index = index;
			this.times = times;
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			value = done;
			if (!(p.containerMenu instanceof MerchantMenu menu)) {
				if (age == 0) throw new ScriptError("NoMenu", "no trader's menu is open");
				return true;
			}
			if (index < 0 || index >= menu.getOffers().size()) throw new ScriptError("there is no trade " + index);
			if (done >= times || menu.getOffers().get(index).isOutOfStock()) return true;
			if (asked < 0) {
				menu.setSelectionHint(index);
				menu.tryMoveItems(index);
				p.connection.send(new ServerboundSelectTradePacket(index));
				asked = age;
				return false;
			}
			ItemStack result = menu.getSlot(2).getItem();
			if (result.isEmpty() || !ItemStack.isSameItem(result, menu.getOffers().get(index).getResult())) {
				if (age < asked + 12) return false;
				if (done == 0) throw new ScriptError("NoItem", "not enough to pay for that trade");
				return true;
			}
			if (age < asked + 2) return false;
			// Paying often empties a slot, so room is looked for only now.
			int to = room(p, result);
			if (to < 0) throw new ScriptError("Full", "no room in the inventory");
			click(p, 2, 0, ContainerInput.PICKUP);
			click(p, to, 0, ContainerInput.PICKUP);
			done++;
			asked = -1;
			return false;
		}
	}

	/** Crafts, at a crafting table within reach when the recipe needs one. */
	public static final class Craft extends InMenu {
		private final Predicate<ItemStack> what;
		private final String name;
		private final int count;
		private Recipes.Recipe recipe;
		private int before = -1;
		private Action child;
		private boolean opened;
		private int asked = -1;
		/** The menu it asked in. */
		private int menu;
		/** When it went back to the own grid, by its own ticks and by the server's clock. */
		private int back = -1;
		private int backSince;
		/** Since when the table is closed. */
		private int closed = -1;
		private int taken = -1;
		/** When it last asked the server for something, by the server's clock. */
		private int since;
		/** What is still to be laid in the grid by hand, by cell; empty when the recipe book does it. */
		private final java.util.ArrayDeque<Integer> cells = new java.util.ArrayDeque<>();
		private List<Item> laid = List.of();
		private int sets;
		/** How many there are once the server has done what it was asked for. */
		private int expected;

		public Craft(Object name, int count) {
			this.what = Items.matching(name);
			this.name = name.toString();
			this.count = count;
		}

		/** The recipe there is enough for; one that needs no table is better, and one of the book quicker. */
		private void choose(LocalPlayer p) {
			List<Recipes.Recipe> all = Recipes.find(p, what).stream().filter(r -> r.at() == null || r.at().equals("crafting_table")).toList();
			recipe = all.stream().filter(r -> Recipes.assign(p, r, 1) != null)
				.min(java.util.Comparator.<Recipes.Recipe>comparingInt(r -> r.at() == null ? 0 : 1).thenComparingInt(r -> r.known() == null ? 1 : 0)).orElse(null);
			if (recipe != null) return;
			if (all.isEmpty()) throw new ScriptError("NoRecipe", name + " can't be crafted");
			String spared = Recipes.spared(p, all);
			throw new ScriptError("NoItem", spared != null ? spared : "not enough to craft " + name);
		}

		@Override
		protected boolean tick(LocalPlayer p) {
			if (before < 0) {
				before = count(p, what);
				choose(p);
			}
			if (child != null) {
				if (!runChild(child, p)) return false;
				child = null;
				opened = true;
			}
			int made = count(p, what) - before;
			if (made >= count) return finish(p, made);
			boolean big = recipe.at() != null;
			boolean table = p.containerMenu instanceof CraftingMenu;
			// Something opened over the own grid. What lies in there stays there, unseen, until it is taken out.
			if (asked >= 0 && menu == p.inventoryMenu.containerId && p.containerMenu != p.inventoryMenu) {
				p.closeContainer();
				back = age;
				backSince = Server.now();
				return false;
			}
			if (back >= 0) {
				// Only now is it sure what the server has put in.
				if (!Server.answered(backSince) && age < back + LATE) return false;
				clear(p, 4);
				back = -1;
				again();
				return false;
			}
			if (!table && (big || p.containerMenu != p.inventoryMenu)) {
				again();
				if (p.containerMenu != p.inventoryMenu) p.closeContainer();
				else if (big && opened) {
					// The server closes one menu before it opens the next, which may come a moment later.
					if (closed < 0) closed = age;
					if (age < closed + 10) return false;
				}
				if (big) openTable(p);
				return false;
			}
			closed = -1;
			// The server only does what is asked in the menu it has open, and says nothing else. Two clicks on a table open two.
			if (asked >= 0 && p.containerMenu.containerId != menu) again();
			if (asked < 0) {
				// Leftovers of the last round are back by now, and may need another recipe.
				try {
					choose(p);
				} catch (ScriptError e) {
					if (made == 0) throw e;
					return finish(p, made);
				}
				if (recipe.at() != null && !table) return false;
				int per = recipe.result().getCount();
				// Several sets in the grid are crafted with one click.
				sets = Math.min(Math.min(16, recipe.result().getMaxStackSize() / per), (count - made + per - 1) / per);
				while (Recipes.assign(p, recipe, sets) == null) sets--;
				expected = made + sets * per;
				if (recipe.known() != null && !Recipes.bookMayTake(p, recipe)) {
					for (int i = 0; i < sets; i++) MC.gameMode.handlePlaceRecipe(p.containerMenu.containerId, recipe.known().id(), false);
				} else {
					laid = Recipes.assign(p, recipe, sets);
					for (int i = 0; i < laid.size(); i++) if (laid.get(i) != net.minecraft.world.item.Items.AIR) cells.add(i);
				}
				asked = age;
				menu = p.containerMenu.containerId;
				since = Server.now();
				taken = -1;
				return false;
			}
			if (!cells.isEmpty()) {
				lay(p, cells.removeFirst(), table ? 3 : 2);
				asked = age;
				since = Server.now();
				return false;
			}
			boolean ready = what.test(p.containerMenu.getSlot(0).getItem());
			if (taken < 0) {
				if (ready && age >= asked + 3) {
					click(p, 0, 0, ContainerInput.QUICK_MOVE);
					taken = age;
					since = Server.now();
				} else if (age > asked + LATE) {
					throw new ScriptError("Timeout", "the server has not answered for a minute, asked to craft " + name);
				} else if (age > asked + 40 && Server.answered(since)) {
					clear(p, table ? 9 : 4);
					throw new ScriptError("Refused", "the server does not craft " + name + " from that");
				}
				return false;
			}
			// The client guesses the first set only. To ask for more before the server has told of the others lays in too much.
			if (made >= expected || age > taken + 20 && Server.answered(since) || age > taken + LATE) asked = -1;
			return false;
		}

		/** What it asked for was lost with the menu, and the grid is back in the inventory. What it has taken still comes. */
		private void again() {
			if (taken >= 0) return;
			asked = -1;
			cells.clear();
		}

		/** Puts one item for each set into a cell of the grid. */
		private void lay(LocalPlayer p, int cell, int grid) {
			int to = 1 + cell / recipe.width() * grid + cell % recipe.width();
			Item item = laid.get(cell);
			int left = sets;
			for (Slot from : p.containerMenu.slots) {
				if (left == 0) return;
				// Only what was counted: not what is worn or in the other hand.
				if (!own(p, from) || from.getContainerSlot() >= 36 || from.getItem().getItem() != item || Items.kept(from.getItem()) != null) continue;
				click(p, from.index, 0, ContainerInput.PICKUP);
				for (; left > 0 && !p.containerMenu.getCarried().isEmpty(); left--) click(p, to, 1, ContainerInput.PICKUP);
				if (!p.containerMenu.getCarried().isEmpty()) click(p, from.index, 0, ContainerInput.PICKUP);
			}
		}

		private void clear(LocalPlayer p, int cells) {
			for (int i = 1; i <= cells; i++) if (p.containerMenu.getSlot(i).hasItem()) click(p, i, 0, ContainerInput.QUICK_MOVE);
		}

		private void openTable(LocalPlayer p) {
			if (opened) throw new ScriptError("NoTable", "the crafting table was closed");
			BlockPos at = null;
			BlockPos feet = p.blockPosition();
			for (BlockPos b : BlockPos.betweenClosed(feet.offset(-5, -5, -5), feet.offset(5, 6, 5))) {
				if (!p.level().getBlockState(b).is(Blocks.CRAFTING_TABLE) || at != null && b.distSqr(feet) >= at.distSqr(feet)) continue;
				if (Sight.onBlock(p, p.getEyePosition(), b, null, null) != null) at = b.immutable();
			}
			if (at == null) throw new ScriptError("NoTable", "crafting " + name + " needs a crafting table within reach");
			child = new Hands.Interact(at, null, true, null);
			adopt(child);
		}

		private boolean finish(LocalPlayer p, int made) {
			value = made;
			if (opened && p.containerMenu != p.inventoryMenu) p.closeContainer();
			return true;
		}

		@Override
		protected void ended() {
			if (child == null) return;
			body.camera.free(child);
			child.ended();
		}
	}
}
