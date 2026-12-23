package dev.psychomode.api;

import dev.psychomode.Psychomode;
import dev.psychomode.act.Build;
import dev.psychomode.act.Hands;
import dev.psychomode.act.Items;
import dev.psychomode.act.Placing;
import dev.psychomode.act.Sweep;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.nav.Walk;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket;
import net.minecraft.util.StringUtil;
import net.minecraft.world.effect.MobEffectInstance;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

import static dev.psychomode.api.Api.later;
import static dev.psychomode.api.Api.now;
import static dev.psychomode.api.Args.map;
import static dev.psychomode.api.Args.player;

final class PlayerApi {
	private PlayerApi() {}

	private static final List<String> FILLERS = List.of("dirt", "cobblestone", "cobbled_deepslate", "netherrack", "andesite", "diorite", "granite", "tuff", "blackstone", "deepslate", "stone");
	private static final Set<String> BAD_FOOD = Set.of("rotten_flesh", "spider_eye", "poisonous_potato", "pufferfish", "chicken", "chorus_fruit",
		"suspicious_stew", "golden_apple", "enchanted_golden_apple", "golden_carrot", "ominous_bottle");

	static void register() {
		now("player.state", a -> state(player()));
		now("player.pos", a -> pos(player().position()));
		now("player.scaffolding", a -> a.run().scaffolding.stream().map(Args::at).toList());
		now("player.target", a -> target(player()));

		later("player.look", a -> {
			LocalPlayer p = player();
			Integer e = a.entity(0);
			if (e != null) return start(a, new Hands.Look(null, e, 0, 0));
			if (a.get(0) instanceof Map<?, ?> m && m.get("yaw") instanceof Number yaw) {
				float pitch = m.get("pitch") instanceof Number n ? n.floatValue() : p.getXRot();
				return start(a, new Hands.Look(null, null, yaw.floatValue(), pitch));
			}
			Vec3 at = a.point(0);
			// Whole numbers mean a block, so its middle.
			boolean block = at.x == Math.rint(at.x) && at.y == Math.rint(at.y) && at.z == Math.rint(at.z);
			return start(a, new Hands.Look(block ? at.add(0.5, 0.5, 0.5) : at, null, 0, 0));
		});
		later("player.goTo", a -> {
			Args.Options o = a.options(1, "reach", "see", "build", "exact", "sprint", "dig", "place", "avoid", "minutes");
			Integer entity = a.entity(0);
			boolean anyHeight = entity == null && a.get(0) instanceof Map<?, ?> m && m.get("y") == null && m.get("x") instanceof Number && m.get("z") instanceof Number;
			List<BlockPos> targets = List.of();
			if (anyHeight) {
				Map<?, ?> m = (Map<?, ?>) a.get(0);
				targets = List.of(BlockPos.containing(((Number) m.get("x")).doubleValue(), 0, ((Number) m.get("z")).doubleValue()));
			} else if (entity == null) {
				targets = a.blocks(0);
			}
			List<Placing.Want> wants = o.flag("build", false) ? wants(a) : null;
			Object place = o.get("place");
			Predicate<ItemStack> blocks = place == null || Boolean.FALSE.equals(place) ? null : Items.matching(Boolean.TRUE.equals(place) ? FILLERS : place);
			Object dig = o.get("dig");
			LongOpenHashSet digAt = null;
			Predicate<BlockState> digs = null;
			if (dig instanceof List<?> l && (l.isEmpty() || !(l.getFirst() instanceof String))) {
				digAt = new LongOpenHashSet();
				for (Object at : l) if (Args.point(at) instanceof Vec3 v) digAt.add(BlockPos.containing(v).asLong());
				if (!digAt.isEmpty()) digs = s -> true;
			} else if (dig != null && !Boolean.FALSE.equals(dig)) {
				digs = Boolean.TRUE.equals(dig) ? s -> true : Blocks.matching(dig);
			}
			LongOpenHashSet avoid = null;
			if (o.get("avoid") instanceof List<?> l) {
				avoid = new LongOpenHashSet();
				for (Object at : l) if (Args.point(at) instanceof Vec3 v) avoid.add(BlockPos.containing(v).asLong());
			}
			return start(a, new Walk(new Walk.Order(targets, wants, anyHeight, entity, o.num("reach", -1), o.flag("see", false), o.flag("exact", false),
				o.flag("sprint", true), digs, digAt, blocks, avoid, o.num("minutes", 10))));
		});
		later("player.press", a -> {
			List<String> keys = a.get(0) instanceof String s ? List.of(s.split("[+ ]+")) : a.get(0) instanceof List<?> l ? l.stream().map(String::valueOf).toList() : null;
			if (keys == null) throw a.bad(0, "keys such as \"forward+jump\"");
			for (String k : keys) if (!KEYS.contains(k)) throw a.bad(0, "keys out of " + String.join(", ", KEYS));
			return start(a, new Hands.Press(keys, (int) a.num(1, 1)));
		});
		later("player.mine", a -> {
			if (a.get(0) instanceof List<?> && Args.point(a.get(0)) == null) {
				Args.Options o = a.options(1, "tool", "patience");
				if (o.get("tool") instanceof String tool) Items.hold(player(), tool);
				return start(a, new Sweep(a.blocks(0), (int) o.num("patience", 10), !(o.get("tool") instanceof String) && o.flag("tool", true)));
			}
			Args.Options o = a.options(1, "tool", "drop");
			if (o.get("tool") instanceof String tool) Items.hold(player(), tool);
			return start(a, new Hands.Mine(a.block(0), !(o.get("tool") instanceof String) && o.flag("tool", true), o.flag("drop", false)));
		});
		later("player.place", a -> start(a, new Build(List.of(Blocks.want(a.block(0), a.text(1))), 30)));
		later("player.build", a -> {
			Args.Options o = a.options(1, "patience", "anyOrder");
			Build build = new Build(wants(a), (int) o.num("patience", 10)).many();
			return start(a, o.flag("anyOrder", false) ? build.anyOrder() : build);
		});
		later("player.interact", a -> {
			Args.Options o = a.options(1, "menu", "item");
			Integer e = a.entity(0);
			return start(a, new Hands.Interact(e == null ? a.block(0) : null, e, o.flag("menu", false), o.get("item")));
		});
		later("player.write", a -> {
			if (!(a.get(1) instanceof List<?> lines) || lines.size() > 4) throw a.bad(1, "a list of up to 4 lines");
			return start(a, new Hands.Write(a.block(0), lines.stream().map(String::valueOf).toList()));
		});
		later("player.attack", a -> start(a, new Hands.Attack(a.someEntity(0), a.options(1, "charge").flag("charge", true))));
		later("player.use", a -> {
			Args.Options o = a.options(0, "item", "ticks");
			return start(a, new Hands.Use(o.get("item"), (int) o.num("ticks", 0)));
		});
		later("player.eat", a -> {
			LocalPlayer p = player();
			Object item = a.has(0) ? a.name(0) : food(p);
			int slot = item == null ? -1 : Items.find(p, Items.matching(item));
			if (slot < 0) return false;
			var food = p.getInventory().getItem(slot).get(DataComponents.FOOD);
			if (food != null && !p.canEat(food.canAlwaysEat())) return false;
			return start(a, new Hands.Use(item, -1));
		});
		now("player.hold", a -> {
			if (a.get(0) instanceof Number n) {
				if (n.intValue() < 0 || n.intValue() > 35) throw a.bad(0, "an item, or a slot from 0 to 35");
				Items.hold(player(), n.intValue());
			}
			else Items.hold(player(), a.name(0));
			return true;
		});
		now("player.wake", a -> {
			LocalPlayer p = player();
			if (p.isSleeping()) p.connection.send(new ServerboundPlayerCommandPacket(p, ServerboundPlayerCommandPacket.Action.STOP_SLEEPING));
			return null;
		});
		now("player.chat", a -> {
			String text = sendable(a, 256);
			mayTalk(CHAT, "chat");
			player().connection.sendChat(text);
			return null;
		});
		now("player.command", a -> {
			String c = sendable(a, 32_000);
			mayTalk(COMMANDS, "commands");
			player().connection.sendCommand(c.startsWith("/") ? c.substring(1) : c);
			return null;
		});
		now("player.respawn", a -> {
			if (player().isDeadOrDying()) {
				player().respawn();
				Minecraft.getInstance().gui.setScreen(null);
			}
			return null;
		});

		later("body.take", a -> Psychomode.body().take(a.run(), (int) a.num(0, 0), a.call()));
		now("body.free", a -> {
			Psychomode.body().free(a.run());
			return null;
		});
	}

	/** A server throws out who sends 10 at once or more than one a second; people mind much sooner. */
	private static final Limit CHAT = new Limit(5, 3000);
	private static final Limit COMMANDS = new Limit(5, 3000);

	/** In a world of one's own nobody else reads it, and the game itself sets no limit there. */
	private static void mayTalk(Limit limit, String what) {
		var own = Minecraft.getInstance().getSingleplayerServer();
		if (own != null && !own.isPublished()) return;
		long wait = limit.take(System.nanoTime() / 1_000_000);
		if (wait > 0) throw new ScriptError("TooMany", "scripts may send 5 " + (what.equals("chat") ? "chat messages" : what) + " at once, then one every 3 seconds; the next one in " + (wait + 999) / 1000 + " s");
	}

	/** Text that a server takes: it throws out whoever sends another. */
	private static String sendable(Args a, int longest) {
		String text = a.text(0);
		if (text.isBlank() || text.length() > longest || !text.chars().allMatch(StringUtil::isAllowedChatCharacter)) {
			throw a.bad(0, "a text of up to " + longest + " characters, without line breaks or \u00a7");
		}
		return text;
	}

	/** The first argument as blocks with positions. */
	private static List<Placing.Want> wants(Args a) {
		String expected = "a list such as [{ x: 1, y: 64, z: 1, block: \"stone\" }]";
		if (!(a.get(0) instanceof List<?> list)) throw a.bad(0, expected);
		List<Placing.Want> wants = new ArrayList<>(list.size());
		for (Object item : list) {
			Vec3 at = Args.point(item);
			if (at == null || !(item instanceof Map<?, ?> m) || !(m.get("block") instanceof String block)) throw a.bad(0, expected);
			wants.add(Blocks.want(BlockPos.containing(at), block));
		}
		return wants;
	}

	static final List<String> KEYS = List.of("forward", "back", "left", "right", "jump", "sneak", "sprint", "attack", "use");

	static Object start(Args a, dev.psychomode.act.Action action) {
		player();
		return Psychomode.body().start(a.run(), a.call(), action);
	}

	static Map<String, Object> pos(Vec3 v) {
		return map("x", v.x, "y", v.y, "z", v.z);
	}

	private static Object state(LocalPlayer p) {
		List<Object> effects = new ArrayList<>();
		for (MobEffectInstance e : p.getActiveEffects()) {
			effects.add(map("id", Items.shorten(BuiltInRegistries.MOB_EFFECT.getKey(e.getEffect().value())), "level", e.getAmplifier() + 1, "ticks", e.getDuration()));
		}
		Vec3 v = p.getDeltaMovement();
		return map("x", p.getX(), "y", p.getY(), "z", p.getZ(), "yaw", (double) net.minecraft.util.Mth.wrapDegrees(p.getYRot()), "pitch", p.getXRot(),
			"block", Args.at(Walk.cell(p)), "speed", v.length(), "health", p.getHealth(), "maxHealth", p.getMaxHealth(), "food", p.getFoodData().getFoodLevel(),
			"air", p.getAirSupply(), "armor", p.getArmorValue(), "level", p.experienceLevel, "onGround", p.onGround(), "inWater", p.isInWater(), "inLava", p.isInLava(),
			"onFire", p.isOnFire(), "sneaking", p.isShiftKeyDown(), "sprinting", p.isSprinting(), "using", p.isUsingItem(), "sleeping", p.isSleeping(), "gliding", p.isFallFlying(), "flying", p.getAbilities().flying, "motion", pos(v),
			"riding", p.getVehicle() == null ? null : WorldApi.entity(p, p.getVehicle()), "fishing", p.fishing == null ? null : map("x", p.fishing.getX(), "y", p.fishing.getY(), "z", p.fishing.getZ(), "bite", p.fishing.biting, "water", p.fishing.isInWater()),
			"dead", p.isDeadOrDying(), "slot", p.getInventory().getSelectedSlot(), "held", ItemsApi.item(p.getMainHandItem()), "offhand", ItemsApi.item(p.getOffhandItem()),
			"mode", Minecraft.getInstance().gameMode.getPlayerMode().getName(), "dimension", Items.shorten(p.level().dimension().identifier()),
			"name", p.getName().getString(), "effects", effects, "attack", p.getAttackStrengthScale(0), "paused", Psychomode.scripts().paused());
	}

	private static Object target(LocalPlayer p) {
		HitResult hit = p.raycastHitResult(1, p);
		if (hit instanceof EntityHitResult e) return map("entity", WorldApi.entity(p, e.getEntity()));
		if (hit instanceof BlockHitResult b && hit.getType() == HitResult.Type.BLOCK) {
			Map<String, Object> out = Args.at(b.getBlockPos());
			out.put("block", Blocks.text(p.level().getBlockState(b.getBlockPos())));
			out.put("face", b.getDirection().getName());
			return out;
		}
		return null;
	}

	/** The food that wastes least, without the ones that hurt or are too good. */
	private static String food(LocalPlayer p) {
		int missing = 20 - p.getFoodData().getFoodLevel();
		String best = null;
		double least = Double.MAX_VALUE;
		for (int i = 0; i < 36; i++) {
			ItemStack s = p.getInventory().getItem(i);
			var food = s.get(DataComponents.FOOD);
			if (food == null || BAD_FOOD.contains(Items.id(s))) continue;
			double waste = Math.max(0, food.nutrition() - missing) * 2 + Math.max(0, missing - food.nutrition());
			if (waste < least) {
				least = waste;
				best = Items.id(s);
			}
		}
		return best;
	}

	static ScriptError gone() {
		return new ScriptError("Gone", "that entity is gone");
	}
}
