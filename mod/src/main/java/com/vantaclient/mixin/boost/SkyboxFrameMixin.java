package com.vantaclient.mixin.boost;

import com.vantaclient.perf.SkyFrames;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Skyboxify collects the skies of a new frame, see {@link SkyFrames}. */
@Pseudo
@Mixin(targets = "btw.lowercase.skyboxify.skybox.SkyboxManager", remap = false)
public abstract class SkyboxFrameMixin {
	@Inject(method = "extractSkyboxes", at = @At("HEAD"), remap = false, require = 0)
	private void vanta$newFrame(CallbackInfo ci) {
		SkyFrames.now++;
	}
}
