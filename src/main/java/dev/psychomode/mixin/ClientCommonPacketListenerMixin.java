package dev.psychomode.mixin;

import dev.psychomode.act.Server;
import net.minecraft.client.multiplayer.ClientCommonPacketListenerImpl;
import net.minecraft.network.protocol.Packet;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientCommonPacketListenerImpl.class)
abstract class ClientCommonPacketListenerMixin {
	@Inject(method = "send", at = @At("HEAD"))
	private void psychomode$sent(Packet<?> packet, CallbackInfo ci) {
		Server.sent(packet);
	}
}
