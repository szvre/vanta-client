package com.vantabench.mixin;

import com.vantabench.Bench;
import net.minecraft.client.multiplayer.ClientPacketListener;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Round-trip times for the long session test (network thread, so the game's own frame rate is not in them). */
@Mixin(ClientPacketListener.class)
public abstract class PongMixin {
	@Inject(method = "handlePongResponse", at = @At("HEAD"))
	private void vantabench$pong(net.minecraft.network.protocol.ping.ClientboundPongResponsePacket p, CallbackInfo ci) {
		Bench.pong(p.time());
	}
}
