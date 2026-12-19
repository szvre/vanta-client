package com.vantaclient.mixin;

import com.vantaclient.screen.VantaBadge;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * The Vanta logo in the bottom-right of the game menu and every menu opened from it (Options,
 * Video Settings, Advancements, Mods...). Not on inventories, chat, or Vanta's own screens.
 */
@Mixin(Screen.class)
public abstract class ScreenBadgeMixin {
	@Inject(method = "extractRenderStateWithTooltipAndSubtitles", at = @At("TAIL"))
	private void vanta$badge(GuiGraphicsExtractor g, int mx, int my, float delta, CallbackInfo ci) {
		Screen self = (Screen) (Object) this;
		Minecraft mc = Minecraft.getInstance();
		if (mc.level == null || !self.isPauseScreen()) return;
		if (self.getClass().getName().startsWith("com.vantaclient.")) return;
		VantaBadge.drawCorner(g, self.width, self.height);
	}
}
