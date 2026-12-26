package com.vantabench.mixin;

import com.mojang.blaze3d.opengl.GlCommandEncoder;
import com.mojang.blaze3d.systems.RenderPass;
import com.mojang.blaze3d.textures.GpuTexture;
import com.mojang.blaze3d.textures.GpuTextureView;
import com.vantabench.Passes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.OptionalDouble;
import java.util.OptionalInt;
import java.util.function.Supplier;

@Mixin(GlCommandEncoder.class)
abstract class PassMixin {
	@Inject(method = "createRenderPass(Ljava/util/function/Supplier;Lcom/mojang/blaze3d/textures/GpuTextureView;Ljava/util/OptionalInt;Lcom/mojang/blaze3d/textures/GpuTextureView;Ljava/util/OptionalDouble;)Lcom/mojang/blaze3d/systems/RenderPass;", at = @At("HEAD"))
	private void vantabench$pass(Supplier<String> label, GpuTextureView c, OptionalInt cc, GpuTextureView d, OptionalDouble dd, CallbackInfoReturnable<RenderPass> ci) {
		Passes.mark(String.valueOf(label.get()));
	}
	@Inject(method = "finishRenderPass", at = @At("RETURN"))
	private void vantabench$done(CallbackInfo ci) { Passes.mark("between passes"); }
	@Inject(method = "clearColorTexture", at = @At("HEAD"))
	private void vantabench$clear(GpuTexture t, int c, CallbackInfo ci) { Passes.mark("clear " + t.getLabel()); }
	@Inject(method = "clearDepthTexture", at = @At("HEAD"))
	private void vantabench$clearDepth(GpuTexture t, double c, CallbackInfo ci) { Passes.mark("clear " + t.getLabel()); }
	@Inject(method = "clearColorAndDepthTextures(Lcom/mojang/blaze3d/textures/GpuTexture;ILcom/mojang/blaze3d/textures/GpuTexture;D)V", at = @At("HEAD"))
	private void vantabench$clearBoth(GpuTexture t, int c, GpuTexture d, double e, CallbackInfo ci) { Passes.mark("clear " + t.getLabel()); }
	@Inject(method = "copyTextureToTexture", at = @At("HEAD"))
	private void vantabench$copy(GpuTexture t, GpuTexture u, int a, int b, int c, int d, int e, int f, int g, CallbackInfo ci) { Passes.mark("copy " + t.getLabel()); }
	@Inject(method = "presentTexture", at = @At("HEAD"))
	private void vantabench$present(GpuTextureView v, CallbackInfo ci) { Passes.mark("present"); }
	@Inject(method = "presentTexture", at = @At("RETURN"))
	private void vantabench$square(GpuTextureView v, CallbackInfo ci) { com.vantabench.Load.draw(); com.vantabench.Square.draw(); }
}
