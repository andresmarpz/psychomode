package dev.psychomode.api;

import dev.psychomode.Psychomode;
import dev.psychomode.act.Items;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.ItemStackWithSlot;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Notes what is in the chests that the player opens with their own hand, as they saw it; scripts note theirs themselves.
 * The stacks themselves are kept too, whoever opened the chest, until the world is left.
 */
public final class ByHand {
	private ByHand() {}

	/** Ticks until a menu no longer comes of a click, with a slow server. */
	private static final int LATE = 60;

	private static BlockPos clicked;
	/** Whether the player had the controls at that click. */
	private static boolean free;
	private static int age;
	/** The menu that is open and the chest it came of, null when it is of none. */
	private static AbstractContainerMenu menu;
	private static Chest chest;
	/** The stacks by their slots, as last seen in each half of a chest. */
	private static final Map<Half, List<ItemStackWithSlot>> SEEN = new HashMap<>();

	private record Half(String dimension, BlockPos at) {}

	/** Whether the player opened that chest, and has had the controls since. */
	private static boolean byHand;

	private record Chest(String dimension, BlockPos at, BlockPos other, String block, int size) {}

	public static void register() {
		UseBlockCallback.EVENT.register((player, level, hand, hit) -> {
			// In a single-player world its server tells of the click as well.
			if (level.isClientSide() && player instanceof LocalPlayer) {
				clicked = hit.getBlockPos().immutable();
				free = own();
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
				if (from != null) chest = chest(p, from);
			}
			boolean noted = byHand;
			byHand = chest != null && free && own() && !Psychomode.body().ownMenu(p);
			// The menu that was left still has what the server sent last. One without a state never got anything.
			if (of != null && left.getStateId() != 0) {
				keep(p, left, of);
				if (noted) note(p, left, of);
			}
		} else if (!own()) {
			byHand = false;
		}
	}

	/** What was seen in a chest, or in one half of a double one; null when nobody has looked. */
	static List<ItemStackWithSlot> seen(LocalPlayer p, BlockPos at) {
		// One that is open may not have been left yet.
		if (chest != null && p.containerMenu == menu && menu.getStateId() != 0) keep(p, menu, chest);
		return SEEN.get(new Half(Items.shorten(p.level().dimension().identifier()), at));
	}

	/** Another block is there now, so what comes there next is another chest. */
	static void gone(BlockPos at) {
		LocalPlayer p = Minecraft.getInstance().player;
		if (!SEEN.isEmpty() && p != null) SEEN.remove(new Half(Items.shorten(p.level().dimension().identifier()), at));
	}

	private static void keep(LocalPlayer p, AbstractContainerMenu menu, Chest chest) {
		List<ItemStackWithSlot> first = new ArrayList<>(), second = new ArrayList<>();
		for (Slot s : menu.slots) {
			if (s.container == p.getInventory() || !s.hasItem()) continue;
			int i = s.getContainerSlot();
			(i < 27 ? first : second).add(new ItemStackWithSlot(i % 27, s.getItem().copy()));
		}
		// The right half of a double chest comes first in its menu.
		SEEN.put(new Half(chest.dimension, chest.other == null ? chest.at : chest.other), first);
		if (chest.other != null) SEEN.put(new Half(chest.dimension, chest.at), second);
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
		byHand = false;
		SEEN.clear();
	}
}