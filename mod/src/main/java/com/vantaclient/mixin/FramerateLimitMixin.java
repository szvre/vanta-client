package com.vantaclient.mixin;

import com.mojang.blaze3d.platform.FramerateLimitTracker;
import com.vantaclient.perf.Modes;
import com.vantaclient.perf.Windowed;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** No drop to 10 FPS when Minecraft thinks its window is minimised, and menus at the speed of the screen instead of 60 FPS. */
@Mixin(FramerateLimitTracker.class)
public abstract class FramerateLimitMixin {
	@Shadow @Final private Minecraft minecraft;
	@Shadow private int framerateLimit;

	@Inject(method = "getFramerateLimit", at = @At("RETURN"), cancellable = true)
	private void vanta$notTen(CallbackInfoReturnable<Integer> cir) {
		if (cir.getReturnValueI() == 10 && framerateLimit > 10 && ((FramerateLimitTracker) (Object) this).getThrottleReason() == FramerateLimitTracker.FramerateThrottleReason.WINDOW_ICONIFIED) cir.setReturnValue(Windowed.whileMinimised(framerateLimit));
		else if (cir.getReturnValueI() == 60) cir.setReturnValue(Modes.menuLimit(minecraft, 60, framerateLimit));
	}
}
