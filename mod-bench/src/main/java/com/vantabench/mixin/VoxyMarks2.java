package com.vantabench.mixin;

import com.vantabench.Passes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(targets = "me.cortex.voxy.client.core.NormalRenderPipeline", remap = false)
abstract class VoxyMarks2 {
	@Inject(method = "postOpaquePreTranslucent", at = @At("HEAD"), require = 0) private void a(CallbackInfo ci) { Passes.mark("voxy ssao"); }
	@Inject(method = "postOpaquePreTranslucent", at = @At("RETURN"), require = 0) private void b(CallbackInfo ci) { Passes.mark("voxy translucent"); }
	@Inject(method = "finish", at = @At("HEAD"), require = 0) private void c(CallbackInfo ci) { Passes.mark("voxy final blit"); }
	@Inject(method = "setupAndBindOpaque", at = @At("HEAD"), require = 0) private void d(CallbackInfo ci) { Passes.mark("voxy opaque draw"); }
}
