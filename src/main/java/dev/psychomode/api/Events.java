package dev.psychomode.api;

import com.mojang.blaze3d.platform.InputConstants;
import dev.psychomode.Psychomode;
import dev.psychomode.Safely;
import dev.psychomode.act.Items;
import dev.psychomode.engine.Engine;
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

import static dev.psychomode.api.Args.map;

/** What scripts can listen to. Nothing is built for events nobody waits for. */
public final class Events {
	private Events() {}

	private static LocalPlayer player;
	private static float health;
	private static boolean dead;
	private static AbstractContainerMenu menu;
	private static Map<String, Integer> items;
	private static int changes;

	public static void register() {
		ClientReceiveMessageEvents.CHAT.register((message, signed, sender, type, time) -> chat(message.getString(), sender == null ? null : sender.name()));
		ClientReceiveMessageEvents.GAME.register((message, overlay) -> {
			if (!overlay) chat(message.getString(), null);
			else Minecraft.getInstance().execute(() -> emit("actionbar", () -> map("text", message.getString())));
		});
	}

	private static void chat(String text, String sender) {
		Minecraft.getInstance().execute(() -> emit("chat", () -> map("text", text, "sender", sender)));
	}

	static void emit(String type, Supplier<Object> value) {
		// Most of the time nothing runs, and a farm or an explosion changes thousands of blocks.
		if (!Engine.ready() || Psychomode.scripts().alive().isEmpty()) return;
		Safely.run("telling scripts of " + type, () -> {
			if (Engine.wants(type)) Engine.event(0, type, value.get());
		});
	}

	/** The player pressed a key, with no screen open. */
	public static void key(InputConstants.Key key) {
		emit("key", () -> map("key", key.getName().replaceFirst("^key\\.(keyboard|mouse)\\.", "")));
	}

	public static void block(BlockPos pos, BlockState before, BlockState now) {
		if (before == now) return;
		if (before.getBlock() != now.getBlock()) ByHand.gone(pos);
		emit("block", () -> {
			Map<String, Object> out = Args.at(pos);
			out.put("block", Blocks.text(now));
			out.put("before", Blocks.text(before));
			return out;
		});
	}

	/** An event one script sends to all. */
	static void send(String type, Object value) {
		Engine.event(0, type, value);
	}

	/** Compares the player with the tick before. */
	public static void tick(LocalPlayer p) {
		if (p != player) {
			// Another body: after death, or in another dimension.
			boolean back = player != null && dead;
			player = p;
			health = p.getHealth();
			dead = p.isDeadOrDying();
			menu = p.containerMenu;
			items = null;
			if (back) emit("respawn", () -> PlayerApi.pos(p.position()));
		}
		float now = p.getHealth();
		if (now < health) {
			float lost = health - now;
			emit("hurt", () -> map("health", now, "lost", lost));
		}
		health = now;
		if (p.isDeadOrDying() && !dead) {
			emit("death", () -> PlayerApi.pos(p.position()));
			BlockPos at = p.blockPosition();
			String where = at.getX() + " " + at.getY() + " " + at.getZ();
			Psychomode.scripts().news("the character died at " + where);
			dev.psychomode.agent.Wake.died(where);
		}
		dead = p.isDeadOrDying();
		if (p.containerMenu != menu) {
			menu = p.containerMenu;
			boolean open = menu != p.inventoryMenu;
			emit("menu", () -> map("open", open));
		}
		if (items == null || changes != p.getInventory().getTimesChanged()) {
			changes = p.getInventory().getTimesChanged();
			Map<String, Integer> have = count(p);
			if (items != null) {
				Map<String, Integer> before = items;
				have.forEach((id, n) -> {
					int more = n - before.getOrDefault(id, 0);
					if (more > 0) emit("item", () -> map("id", id, "count", more, "total", n));
				});
			}
			items = have;
		}
	}

	private static Map<String, Integer> count(LocalPlayer p) {
		Map<String, Integer> out = new HashMap<>();
		for (int i = 0; i < 36; i++) {
			ItemStack s = p.getInventory().getItem(i);
			if (!s.isEmpty()) out.merge(Items.shorten(BuiltInRegistries.ITEM.getKey(s.getItem())), s.getCount(), Integer::sum);
		}
		return out;
	}
}
