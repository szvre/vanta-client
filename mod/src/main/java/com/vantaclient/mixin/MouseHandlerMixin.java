package com.vantaclient.mixin;

import com.vantaclient.hud.Hud;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Counts real mouse clicks for the CPS and keystrokes modules (only while playing, not in menus). */
@Mixin(MouseHandler.class)
public abstract class MouseHandlerMixin {
	@Shadow @Final private Minecraft minecraft;

	@Inject(method = "onButton", at = @At("HEAD"))
	private void vanta$countClick(long window, MouseButtonInfo info, int action, CallbackInfo ci) {
		if (action == 1 && minecraft.screen == null && minecraft.player != null) Hud.click(com.vantaclient.util.Keys.button(info.button()));
	}
}
