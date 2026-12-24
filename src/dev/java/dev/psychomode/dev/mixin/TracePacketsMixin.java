package dev.psychomode.dev.mixin;

import dev.psychomode.dev.Trace;
import net.minecraft.client.multiplayer.ClientPacketListener;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The server told of it: first where packets come in, then on the game's thread. */
@Mixin(ClientPacketListener.class)
abstract class TracePacketsMixin {
	@Inject(method = "handleSetHealth", at = @At("HEAD"))
	private void handleSetHealthHead(CallbackInfo info) {
		Trace.mark("packet health");
	}

	@Inject(method = "handleSystemChat", at = @At("HEAD"))
	private void handleSystemChatHead(CallbackInfo info) {
		Trace.mark("packet chat");
	}
}
