package com.vantabench.mixin;

import com.vantabench.Bench;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
	@Inject(method = "runTick", at = @At("HEAD"))
	private void vantabench$frame(boolean renderLevel, CallbackInfo ci) {
		if (Bench.ON) Bench.frame((Minecraft) (Object) this);
	}

	@Inject(method = "tick", at = @At("TAIL"))
	private void vantabench$tick(CallbackInfo ci) {
		if (Bench.ON) Bench.tick((Minecraft) (Object) this);
	}
}
