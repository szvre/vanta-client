package com.vantabench.mixin;

import com.vantabench.Passes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(targets = "net.caffeinemc.mods.sodium.client.render.chunk.DefaultChunkRenderer", remap = false)
abstract class SodiumMarks {
	@Inject(method = "render", at = @At("HEAD"), require = 0) private void a(CallbackInfo ci) { Passes.mark("sodium terrain"); }
	@Inject(method = "render", at = @At("RETURN"), require = 0) private void b(CallbackInfo ci) { Passes.mark("after terrain"); }
}
