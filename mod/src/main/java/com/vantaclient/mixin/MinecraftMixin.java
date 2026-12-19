package com.vantaclient.mixin;

import com.vantaclient.dev.SelfTest;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Client tick hook; only drives the developer self-test (inactive unless -Dvanta.selftest=screens). */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
	@Inject(method = "tick", at = @At("TAIL"))
	private void vanta$tick(CallbackInfo ci) {
		if (SelfTest.ACTIVE) SelfTest.tick((Minecraft) (Object) this);
		com.vantaclient.online.VantaOnline.tick((Minecraft) (Object) this);
		com.vantaclient.online.Social.tick((Minecraft) (Object) this);
		com.vantaclient.hud.Stats.tick();
		com.vantaclient.perf.Benchmark.tick((Minecraft) (Object) this);
		com.vantaclient.perf.Visuals.tick((Minecraft) (Object) this);
	}
}
