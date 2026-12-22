package com.vantaclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.vantaclient.screen.TitleLayout;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * With the Vanta title screen on, the bottom-left version text ("Minecraft 1.21.11/Fabric
 * (Modded)", plus any lines other mods hang on it) makes way for the Vanta logo. Priority 1500
 * makes this the outermost wrapper, so mods wrapping the same call are skipped too.
 */
@Mixin(value = TitleScreen.class, priority = 1500)
public abstract class TitleVersionMixin {
	@WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;drawString(Lnet/minecraft/client/gui/Font;Ljava/lang/String;III)V"))
	private void vanta$hideVersion(GuiGraphics g, Font font, String text, int x, int y, int color, Operation<Void> op) {
		// hidden client or the original menu: the plain version, as without any mods
		if (com.vantaclient.config.VantaConfig.get().hideClient || com.vantaclient.screen.MainMenu.original()) op.call(g, font, "Minecraft " + net.minecraft.SharedConstants.getCurrentVersion().name(), x, y, color);
		else if (!TitleLayout.enabled()) op.call(g, font, text, x, y, color);
	}
}
