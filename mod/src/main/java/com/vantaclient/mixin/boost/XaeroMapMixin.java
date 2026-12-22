package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Xaero's World Map builds its map a little on every single frame. At several hundred FPS that is
 * far more often than it needs, so while you play it runs at most 100 times a second. With a
 * screen open (the map itself) nothing changes.
 */
@Pseudo
@Mixin(targets = "xaero.map.MapProcessor", remap = false)
public abstract class XaeroMapMixin {
	@Inject(method = "onRenderProcess", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private void vanta$notEveryFrame(CallbackInfo ci) {
		if (Boost.skipMapWork()) ci.cancel();
	}
}
