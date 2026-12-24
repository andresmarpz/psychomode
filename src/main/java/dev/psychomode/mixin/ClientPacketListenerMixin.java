package dev.psychomode.mixin;

import dev.psychomode.act.Server;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundBlockChangedAckPacket;
import net.minecraft.network.protocol.game.ClientboundSetTimePacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPacketListener.class)
abstract class ClientPacketListenerMixin {
	/** At the end, as the beginning runs on the network's thread too. */
	@Inject(method = "handleSetTime", at = @At("TAIL"))
	private void psychomode$clock(ClientboundSetTimePacket packet, CallbackInfo ci) {
		Server.clock();
	}

	@Inject(method = "handleBlockChangedAck", at = @At("TAIL"))
	private void psychomode$confirm(ClientboundBlockChangedAckPacket packet, CallbackInfo ci) {
		Server.confirm(packet.sequence());
	}
}
