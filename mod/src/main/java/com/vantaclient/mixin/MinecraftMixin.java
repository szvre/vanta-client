package com.vantaclient.mixin;

import com.vantaclient.dev.SelfTest;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Client tick and frame hooks: online, HUD measurements, performance, and the developer self-test. */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
	@Inject(method = "runTick", at = @At("HEAD"))
	private void vanta$frame(boolean advance, CallbackInfo ci) {
		Minecraft mc = (Minecraft) (Object) this;
		com.vantaclient.perf.Windowed.frame(mc);
		if (com.vantaclient.dev.MinimiseTest.ACTIVE) com.vantaclient.dev.MinimiseTest.frame();
		if (mc.level != null && !mc.isPaused()) com.vantaclient.perf.Freezes.frame(mc);
		else com.vantaclient.perf.Freezes.pause();
	}

	@Inject(method = "stop", at = @At("HEAD")) // the player ends the game; a crash never comes along here
	private void vanta$closing(CallbackInfo ci) {
		com.vantaclient.perf.DriverBoost.ended();
		com.vantaclient.perf.VulkanChoice.ended();
		com.vantaclient.perf.JoinReady.ended();
	}

	@Inject(method = "tick", at = @At("TAIL"))
	private void vanta$tick(CallbackInfo ci) {
		com.vantaclient.util.TitleBar.tick();
		com.vantaclient.perf.DriverBoost.tick();
		if (SelfTest.ACTIVE) SelfTest.tick((Minecraft) (Object) this);
		if (com.vantaclient.dev.StressTest.ACTIVE) com.vantaclient.dev.StressTest.tick((Minecraft) (Object) this);
		if (com.vantaclient.dev.MinimiseTest.ACTIVE) com.vantaclient.dev.MinimiseTest.tick((Minecraft) (Object) this);
		if (com.vantaclient.dev.MenuTest.ACTIVE) com.vantaclient.dev.MenuTest.tick((Minecraft) (Object) this);
		com.vantaclient.online.VantaOnline.tick((Minecraft) (Object) this);
		com.vantaclient.online.Social.tick((Minecraft) (Object) this);
		com.vantaclient.hud.Stats.tick();
		com.vantaclient.perf.AfterBreak.tick((Minecraft) (Object) this);
		com.vantaclient.perf.JoinReady.tick((Minecraft) (Object) this);
		com.vantaclient.perf.Benchmark.tick((Minecraft) (Object) this);
		com.vantaclient.perf.Visuals.tick((Minecraft) (Object) this);
	}
}
