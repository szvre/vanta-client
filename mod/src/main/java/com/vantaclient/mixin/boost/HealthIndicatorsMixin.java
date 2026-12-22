package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The Health Indicators mod: works out once per tick, not per frame, which mob you look at. */
@Pseudo
@Mixin(targets = "fabric.io.github.adytech99.healthindicators.RenderTracker", remap = false)
public abstract class HealthIndicatorsMixin {
	@Inject(method = "isTargeted", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private static void vanta$known(LivingEntity e, CallbackInfoReturnable<Boolean> cir) {
		int known = Boost.lookedAt(e);
		if (known >= 0) cir.setReturnValue(known == 1);
	}

	@Inject(method = "isTargeted", at = @At("RETURN"), require = 0, remap = false)
	private static void vanta$remember(LivingEntity e, CallbackInfoReturnable<Boolean> cir) {
		Boost.rememberLook(e, cir.getReturnValueZ());
	}
}
