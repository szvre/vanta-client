package com.vantaclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.vantaclient.hud.Crosshair;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Your own crosshair in the place of Minecraft's picture (the first sprite drawn; the attack indicator stays). */
@Mixin(Gui.class)
public abstract class CrosshairMixin {
	@WrapOperation(method = "renderCrosshair", at = @At(value = "INVOKE", ordinal = 0,
			target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
	private void vanta$crosshair(GuiGraphics g, RenderPipeline p, Identifier id, int x, int y, int w, int h, Operation<Void> op) {
		if (Crosshair.active()) Crosshair.render(g);
		else op.call(g, p, id, x, y, w, h);
	}
}
