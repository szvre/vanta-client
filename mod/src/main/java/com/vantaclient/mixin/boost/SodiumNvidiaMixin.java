package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverBoost;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Sodium tells NVIDIA's driver not to use a second CPU core. {@link DriverBoost} removes the reason for it. */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.compatibility.workarounds.nvidia.NvidiaWorkarounds", remap = false)
public abstract class SodiumNvidiaMixin {
	@Inject(method = "applyContextChanges$Windows", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private static void vanta$keepSecondCore(CallbackInfo ci) {
		if (DriverBoost.takeOver()) ci.cancel();
	}
}
