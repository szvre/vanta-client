package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverAnswers;
import org.lwjgl.opengl.GL11;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** The same question again while Voxy sorts out what is hidden; see {@link VoxyRenderMixin}. */
@Pseudo
@Mixin(targets = {"me.cortex.voxy.client.core.rendering.util.HiZBuffer", "me.cortex.voxy.client.core.rendering.util.HiZBuffer2"}, remap = false)
public abstract class VoxyDepthMixin {
	@Redirect(method = "buildMipChain", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL11;glGetInteger(I)I"), require = 0, remap = false)
	private int vanta$framebuffer(int what, int texture, int width, int height) {
		return DriverAnswers.ask(17, ((long) System.identityHashCode(this) << 32) ^ ((long) texture << 40) ^ ((long) width << 16) ^ height, () -> GL11.glGetInteger(what));
	}
}
