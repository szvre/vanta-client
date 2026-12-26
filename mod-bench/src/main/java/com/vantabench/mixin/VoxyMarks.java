package com.vantabench.mixin;

import com.vantabench.Passes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(targets = "me.cortex.voxy.client.core.AbstractRenderPipeline", remap = false)
abstract class VoxyMarks {
	@Inject(method = "runPipeline", at = @At("HEAD"), require = 0) private void a(CallbackInfo ci) { Passes.mark("voxy setup"); }
	@Inject(method = "initDepthStencil", at = @At("HEAD"), require = 0) private void b(CallbackInfo ci) { Passes.mark("voxy depth/stencil copy"); }
	@Inject(method = "initDepthStencil", at = @At("RETURN"), require = 0) private void c(CallbackInfo ci) { Passes.mark("voxy after depth copy"); }
	@Inject(method = "innerPrimaryWork", at = @At("HEAD"), require = 0) private void d(CallbackInfo ci) { Passes.mark("voxy hidden-surface search"); }
	@Inject(method = "innerPrimaryWork", at = @At("RETURN"), require = 0) private void e(CallbackInfo ci) { Passes.mark("voxy after search"); }
	@Inject(method = "runPipeline", at = @At("RETURN"), require = 0) private void f(CallbackInfo ci) { Passes.mark("after voxy"); }
}
