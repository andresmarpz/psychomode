package dev.psychomode.api;

import dev.psychomode.Psychomode;
import dev.psychomode.act.Items;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ShulkerBoxMenu;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.BarrelBlock;
import net.minecraft.world.level.block.ChestBlock;
import net.minecraft.world.level.block.ShulkerBoxBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.ChestType;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Notes what is in the chests that the player opens with their own hand, as they saw it; scripts note theirs themselves. */
public final class ByHand {
	private ByHand() {}

	/** Ticks until a menu no longer comes of a click, with a slow server. */
	private static final int LATE = 60;

	private static BlockPos clicked;
	private static int age;
	/** The menu that is open, whose it may be, and the chest it came of; the chest is null for one that is not to be noted. */
	private static AbstractContainerMenu menu;
	private static Chest chest;

	private record Chest(String dimension, BlockPos at, BlockPos other, String block, int size) {}

	public static void register() {
		UseBlockCallback.EVENT.register((player, level, hand, hit) -> {
			// In a single-player world its server tells of the click as well.
			if (level.isClientSide() && player instanceof LocalPlayer) {
				clicked = own() ? hit.getBlockPos().immutable() : null;
				age = 0;
			}
			return InteractionResult.PASS;
		});
	}

	/** Whether the player has the controls. */
	private static boolean own() {
		return Psychomode.body() != null && (Psychomode.body().holder() == null || Psychomode.scripts().paused());
	}

	public static void tick(LocalPlayer p) {
		if (clicked != null && ++age > LATE) clicked = null;
		if (p.containerMenu != menu) {
			// All of it is forgotten first: what goes wrong below must not come again each tick.
			AbstractContainerMenu left = menu;
			Chest of = chest;
			BlockPos from = clicked;
			menu = p.containerMenu;
			chest = null;
			if (menu != p.inventoryMenu) {
				clicked = null;
				if (from != null && own() && !Psychomode.body().ownMenu(p)) chest = chest(p, from);
			}
			// The menu that was left still has what the server sent last. One without a state never got anything.
			if (of != null && left.getStateId() != 0) note(p, left, of);
		} else if (chest != null && !own()) {
			chest = null;
		}
	}

	/** The chest at a place, or null when there is none or the menu can't be its own, as with a server's shop. */
	private static Chest chest(LocalPlayer p, BlockPos at) {
		BlockState state = p.level().getBlockState(at);
		BlockPos other = null;
		if (state.getBlock() instanceof ChestBlock && menu instanceof ChestMenu) {
			ChestType type = state.getValue(ChestBlock.TYPE);
			if (type != ChestType.SINGLE) other = ChestBlock.getConnectedBlockPos(at, state);
			if (type == ChestType.RIGHT) {
				BlockPos right = at;
				at = other;
				other = right;
			}
		} else if (!(state.getBlock() instanceof BarrelBlock && menu instanceof ChestMenu || state.getBlock() instanceof ShulkerBoxBlock && menu instanceof ShulkerBoxMenu)) {
			return null;
		}
		int size = (int) menu.slots.stream().filter(s -> s.container != p.getInventory()).count();
		if (size != (other == null ? 27 : 54)) return null;
		return new Chest(Items.shorten(p.level().dimension().identifier()), at, other, Items.shorten(BuiltInRegistries.BLOCK.getKey(state.getBlock())), size);
	}

	private static void note(LocalPlayer p, AbstractContainerMenu menu, Chest chest) {
		List<Map<String, Object>> items = new ArrayList<>();
		for (Slot s : menu.slots) if (s.container != p.getInventory() && s.hasItem()) items.add(ItemsApi.item(s.getItem()));
		Chests.note(UiApi.memory(), chest.dimension, place(chest.at), chest.other == null ? null : place(chest.other), chest.block, chest.size, items,
			id -> new ItemStack(BuiltInRegistries.ITEM.getValue(Identifier.parse(id))).getMaxStackSize(), System.currentTimeMillis() / 1000);
	}

	private static Map<String, Object> place(BlockPos at) {
		return Args.map("x", at.getX(), "y", at.getY(), "z", at.getZ());
	}

	/** Forgets the menu, when the world is left. */
	public static void leave() {
		clicked = null;
		menu = null;
		chest = null;
	}
}