package com.vantaclient.mixin;

import com.vantaclient.online.VantaOnline;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Adds the small Vanta logo after the names of Vanta players in the tab list. */
@Mixin(PlayerTabOverlay.class)
public abstract class PlayerTabOverlayMixin {
	@Inject(method = "getNameForDisplay", at = @At("RETURN"), cancellable = true)
	private void vanta$badge(PlayerInfo info, CallbackInfoReturnable<Component> cir) {
		if (com.vantaclient.config.VantaConfig.get().hideClient) return;
		cir.setReturnValue(VantaOnline.decorate(info, cir.getReturnValue()));
	}
}
