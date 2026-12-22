package com.vantaclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.vantaclient.screen.TitleLayout;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** 26.3 copy of the version-text hider (method and drawing call were renamed). */
@Mixin(value = TitleScreen.class, priority = 1500)
public abstract class TitleVersionMixin {
	@WrapOperation(method = "extractRenderState", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;text(Lnet/minecraft/client/gui/Font;Ljava/lang/String;III)V"))
	private void vanta$hideVersion(GuiGraphicsExtractor g, Font font, String text, int x, int y, int color, Operation<Void> op) {
		// hidden client or the original menu: the plain version, as without any mods
		if (com.vantaclient.config.VantaConfig.get().hideClient || com.vantaclient.screen.MainMenu.original()) op.call(g, font, "Minecraft " + net.minecraft.SharedConstants.getCurrentVersion().name(), x, y, color);
		else if (!TitleLayout.enabled()) op.call(g, font, text, x, y, color);
	}
}
