package com.vantaclient.mixin.boost;

import com.vantaclient.perf.SkyFrames;
import java.util.List;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Throws away the skies of earlier frames that were never drawn, see {@link SkyFrames}. */
@Pseudo
@Mixin(targets = "btw.lowercase.skyboxify.skybox.renderer.FeatureRenderer", remap = false)
public abstract class SkyboxLeftoverMixin {
	@Shadow(remap = false)
	@Final
	protected List<?> submits;

	@Unique
	private long vanta$frame;

	@Inject(method = "submit", at = @At("HEAD"), remap = false, require = 0)
	private void vanta$onlyThisFrame(CallbackInfo ci) {
		if (vanta$frame == SkyFrames.now) return;
		vanta$frame = SkyFrames.now;
		submits.clear();
	}
}
