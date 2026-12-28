package com.vantaclient.mixin.boost;

import com.vantaclient.perf.VulkanChoice;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Minecraft 26.2 and 26.3 try OpenGL first unless the player picks something else. 26.4 starts with Vulkan by itself. */
@Pseudo
@Mixin(targets = "net.minecraft.client.PreferredGraphicsApi", remap = false)
public abstract class GraphicsApiMixin {
	@Inject(method = "getBackendsToTry", at = @At("RETURN"), require = 0, remap = false)
	private void vanta$vulkanFirst(CallbackInfoReturnable<Object[]> cir) {
		if (((Enum<?>) (Object) this).name().equals("DEFAULT")) VulkanChoice.order(cir.getReturnValue());
	}
}
