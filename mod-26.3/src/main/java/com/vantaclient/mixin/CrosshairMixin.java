package com.vantaclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.renderpearl.api.pipeline.RenderPipeline;
import com.vantaclient.hud.Crosshair;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Your own crosshair in the place of Minecraft's picture (the first sprite drawn; the attack indicator stays). */
@Mixin(Hud.class)
public abstract class CrosshairMixin {
	@WrapOperation(method = "extractCrosshair", at = @At(value = "INVOKE", ordinal = 0,
			target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;blitSprite(Lcom/mojang/renderpearl/api/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
	private void vanta$crosshair(GuiGraphicsExtractor g, RenderPipeline p, Identifier id, int x, int y, int w, int h, Operation<Void> op) {
		if (Crosshair.active()) Crosshair.render(g);
		else op.call(g, p, id, x, y, w, h);
	}
}
