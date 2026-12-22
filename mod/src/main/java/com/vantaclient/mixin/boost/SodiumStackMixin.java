package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import org.lwjgl.system.MemoryStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** Every box of every mob asks which scratch memory belongs to this thread: on the render thread that is known. */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.render.immediate.model.EntityRenderer", remap = false)
public abstract class SodiumStackMixin {
	@Redirect(method = "renderCuboid", at = @At(value = "INVOKE", target = "Lorg/lwjgl/system/MemoryStack;stackPush()Lorg/lwjgl/system/MemoryStack;"), require = 0, remap = false)
	private static MemoryStack vanta$known() {
		return Boost.pushStack();
	}
}
