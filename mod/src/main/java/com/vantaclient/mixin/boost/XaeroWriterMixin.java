package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * The part of Xaero's World Map that writes new terrain into the map. It works out from the time that
 * has passed how much to do, so running it 100 times a second fills the map just as fast.
 */
@Pseudo
@Mixin(targets = "xaero.map.MapWriter", remap = false)
public abstract class XaeroWriterMixin {
	@Inject(method = "onRender", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private void vanta$notEveryFrame(CallbackInfo ci) {
		if (Boost.skipMapWriting()) ci.cancel();
	}
}
