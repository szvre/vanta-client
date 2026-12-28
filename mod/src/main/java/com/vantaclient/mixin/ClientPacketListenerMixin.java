package com.vantaclient.mixin;

import com.vantaclient.hud.Stats;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundSetTimePacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Server time updates, for the TPS module (TAIL: only the main-thread pass gets this far). */
@Mixin(ClientPacketListener.class)
public abstract class ClientPacketListenerMixin {
	/** HEAD: the first (network-thread) pass, so the ping isn't delayed by a game tick. */
	@Inject(method = "handlePongResponse", at = @At("HEAD"))
	private void vanta$pong(net.minecraft.network.protocol.ping.ClientboundPongResponsePacket p, CallbackInfo ci) {
		Stats.onPong(p.time());
	}

	/** The server let you in: the Rejoin button offers this one from now on. */
	@Inject(method = "handleLogin", at = @At("TAIL"))
	private void vanta$joined(net.minecraft.network.protocol.game.ClientboundLoginPacket p, CallbackInfo ci) {
		var server = ((ClientPacketListener) (Object) this).getServerData();
		com.vantaclient.util.LastServer.joined(server);
		com.vantaclient.util.Reconnect.trying(server);
	}

	@Inject(method = "handleSetTime", at = @At("TAIL"))
	private void vanta$time(ClientboundSetTimePacket p, CallbackInfo ci) {
		Stats.onServerTime(p.gameTime());
	}
}
