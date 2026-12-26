package com.vantabench.mixin;

import com.mojang.blaze3d.systems.RenderSystem;
import com.vantabench.Feel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(RenderSystem.class)
public abstract class FeelMixin {
	@Inject(method = "flipFrame", at = @At("RETURN"))
	private static void vantabench$flipped(CallbackInfo ci) { Feel.flipped(); }
}
