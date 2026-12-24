package dev.psychomode.act;

import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.network.protocol.Packet;
import net.minecraft.network.protocol.common.ServerboundClientInformationPacket;
import net.minecraft.network.protocol.common.ServerboundCustomPayloadPacket;
import net.minecraft.network.protocol.common.ServerboundKeepAlivePacket;
import net.minecraft.network.protocol.common.ServerboundPongPacket;
import net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket;
import net.minecraft.network.protocol.game.ServerboundChatAckPacket;
import net.minecraft.network.protocol.game.ServerboundChatSessionUpdatePacket;
import net.minecraft.network.protocol.game.ServerboundChunkBatchReceivedPacket;
import net.minecraft.network.protocol.game.ServerboundClientTickEndPacket;
import net.minecraft.network.protocol.game.ServerboundMovePlayerPacket;
import net.minecraft.network.protocol.game.ServerboundMoveVehiclePacket;
import net.minecraft.network.protocol.game.ServerboundPaddleBoatPacket;
import net.minecraft.network.protocol.game.ServerboundPlayerAbilitiesPacket;
import net.minecraft.network.protocol.game.ServerboundPlayerActionPacket;
import net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket;
import net.minecraft.network.protocol.game.ServerboundPlayerInputPacket;
import net.minecraft.network.protocol.game.ServerboundPlayerLoadedPacket;
import net.minecraft.network.protocol.game.ServerboundPunchPacket;
import net.minecraft.network.protocol.game.ServerboundRecipeBookSeenRecipePacket;
import net.minecraft.network.protocol.game.ServerboundSeenAdvancementsPacket;
import net.minecraft.network.protocol.game.ServerboundSetCarriedItemPacket;
import net.minecraft.network.protocol.game.ServerboundUseItemOnPacket;
import net.minecraft.network.protocol.game.ServerboundUseItemPacket;
import net.minecraft.network.protocol.ping.ServerboundPingRequestPacket;
import net.minecraft.world.level.block.Block;

import java.util.ArrayList;
import java.util.List;

/**
 * Tells a server that is late from one that refuses. It sends its time every 20 of its own ticks, in order with all else:
 * once a few of those came, what it did about something asked before them came too. What is done to blocks has numbers, and
 * it confirms them within a tick, after all that came of it: so for those it is known much sooner.
 *
 * But one that stood still while a block was mined has not mined it long enough by its own ticks. It confirms, the block is
 * back, and it breaks some time later without another word.
 */
public final class Server {
	/** Longer ago than any answer takes. */
	private static final int LONG_AGO = Integer.MIN_VALUE / 2;
	private static int clocks;
	/** The last number given to something done to a block, when that was by its clock, and the last one it confirmed. */
	private static int number;
	private static int numbered = LONG_AGO;
	private static int confirmed;
	/** When it was last asked for something without a number, and the first number given after that, or 0. */
	private static int asked = LONG_AGO;
	private static int after;
	/** What is mined now, and since which tick of the player. */
	private static Block mines;
	private static int began;
	/** Blocks broken here that it has not confirmed, and those it still mines: there `clocks` is when that is given up. */
	private static final List<Broken> BROKEN = new ArrayList<>();
	private static final List<Broken> LATE = new ArrayList<>();

	/** @param clocks how often it tells its time at most until it has mined this from the beginning */
	private record Broken(BlockPos pos, Block block, int number, int clocks) {
		boolean stands() {
			var level = Minecraft.getInstance().level;
			return level != null && level.getBlockState(pos).is(block);
		}
	}

	/** All that it was asked for up to a moment. */
	public record Moment(int number, int numbered, int asked, int after) {}

	private Server() {}

	/** Its time has come. */
	public static void clock() {
		clocks++;
	}

	/** This moment, for {@link #answered(int)}. */
	static int now() {
		return clocks;
	}

	/** Whether it has gone on for 40 ticks since then. One time may have been on its way already. */
	static boolean answered(int since) {
		return clocks - since > 2;
	}

	/** Something is sent to it. */
	public static void sent(Packet<?> packet) {
		switch (packet) {
			case ServerboundUseItemOnPacket p -> number(p.sequence());
			case ServerboundUseItemPacket p -> number(p.sequence());
			case ServerboundPlayerActionPacket p when p.getSequence() > 0 -> {
				number(p.getSequence());
				mine(p);
			}
			case ServerboundPlayerActionPacket p when p.getAction() == ServerboundPlayerActionPacket.Action.ABORT_DESTROY_BLOCK
				|| p.getAction() == ServerboundPlayerActionPacket.Action.CHANGE_DESTROY_DIRECTION -> {}
			// Goes on all the time, and nothing comes of it that somebody would wait for.
			case ServerboundMovePlayerPacket _, ServerboundMoveVehiclePacket _, ServerboundPaddleBoatPacket _, ServerboundPlayerInputPacket _,
				ServerboundPlayerCommandPacket _, ServerboundPlayerAbilitiesPacket _, ServerboundClientTickEndPacket _, ServerboundPunchPacket _,
				ServerboundSetCarriedItemPacket _, ServerboundAcceptTeleportationPacket _, ServerboundPlayerLoadedPacket _, ServerboundChunkBatchReceivedPacket _,
				ServerboundChatAckPacket _, ServerboundChatSessionUpdatePacket _, ServerboundRecipeBookSeenRecipePacket _, ServerboundSeenAdvancementsPacket _,
				ServerboundClientInformationPacket _, ServerboundCustomPayloadPacket _, ServerboundKeepAlivePacket _, ServerboundPongPacket _,
				ServerboundPingRequestPacket _ -> {}
			default -> ask();
		}
	}

	private static void mine(ServerboundPlayerActionPacket p) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.level == null || mc.player == null) return;
		if (p.getAction() == ServerboundPlayerActionPacket.Action.START_DESTROY_BLOCK) {
			mines = mc.level.getBlockState(p.getPos()).getBlock();
			began = mc.player.tickCount;
		} else if (p.getAction() == ServerboundPlayerActionPacket.Action.STOP_DESTROY_BLOCK && mines != null) {
			// The first time it tells may come at once.
			BROKEN.add(new Broken(p.getPos().immutable(), mines, p.getSequence(), Math.max(0, mc.player.tickCount - began) / 20 + 2));
		}
	}

	/** Something was done to a block, with this number. In another world they begin again. */
	public static void number(int n) {
		if (n <= number) {
			confirmed = 0;
			BROKEN.clear();
			LATE.clear();
		}
		number = n;
		numbered = clocks;
		if (after == 0) after = n;
	}

	/** It was asked for something that has no number. */
	public static void ask() {
		asked = clocks;
		after = 0;
	}

	/** It has done all up to this number. */
	public static void confirm(int n) {
		confirmed = Math.max(confirmed, n);
		BROKEN.removeIf(b -> {
			if (b.number > n) return false;
			// Looked at now only: later another one may have fallen into its place.
			if (b.stands()) LATE.add(new Broken(b.pos, b.block, b.number, clocks + b.clocks));
			return true;
		});
	}

	public static Moment moment() {
		return new Moment(number, numbered, asked, after);
	}

	/** Whether what it did about all that was asked up to then is known here. */
	public static boolean answered(Moment m) {
		LATE.removeIf(b -> clocks > b.clocks || !b.stands());
		if (LATE.stream().anyMatch(b -> b.number <= m.number)) return false;
		return (confirmed >= m.number || answered(m.numbered)) && (m.after > 0 && confirmed >= m.after || answered(m.asked));
	}
}
