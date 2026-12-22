package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Sodium goes through every visible chunk in every frame to note which moving textures (water, fire,
 * portals) are on screen. The game asks for that 20 times a second, so 100 times a second is plenty.
 */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.render.chunk.RenderSectionManager", remap = false)
public abstract class SodiumSpritesMixin {
	@Inject(method = "tickVisibleRenders", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private void vanta$notEveryFrame(CallbackInfo ci) {
		if (Boost.skipSprites()) ci.cancel();
	}
}
