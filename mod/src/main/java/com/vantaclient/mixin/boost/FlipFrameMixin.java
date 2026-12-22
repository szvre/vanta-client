package com.vantaclient.mixin.boost;

import com.mojang.blaze3d.systems.RenderSystem;
import com.vantaclient.perf.FrameFence;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The end of every frame, for {@link FrameFence}. */
@Mixin(RenderSystem.class)
public abstract class FlipFrameMixin {
	@Inject(method = "flipFrame", at = @At("RETURN"))
	private static void vanta$endFrame(CallbackInfo ci) {
		if (!com.vantaclient.perf.Boost.OPENGL) return;
		FrameFence.endFrame();
		com.vantaclient.perf.DriverAnswers.nextFrame();
	}
}
