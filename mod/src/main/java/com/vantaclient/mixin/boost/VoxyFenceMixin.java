package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverAnswers;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** "Is this upload through?": every fourth frame is enough, "not yet" is always a safe answer. */
@Pseudo
@Mixin(targets = "me.cortex.voxy.client.core.gl.GlFence", remap = false)
public abstract class VoxyFenceMixin {
	@Inject(method = "signaled", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private void vanta$later(CallbackInfoReturnable<Boolean> cir) {
		if (DriverAnswers.skipFence()) cir.setReturnValue(false);
	}
}
