package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverAnswers;
import net.minecraft.client.Minecraft;
import org.lwjgl.opengl.GL45;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Which depth picture the game's framebuffer has, asked by Voxy's shading in every frame (a fifth of
 * all frame time with NVIDIA's second core on). A new picture (window size) is a new key.
 */
@Pseudo
@Mixin(targets = "me.cortex.voxy.client.core.SSAO", remap = false)
public abstract class VoxyShadeMixin {
	@Redirect(method = "computeSSAO", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL45;glGetNamedFramebufferAttachmentParameteri(III)I"), require = 0, remap = false)
	private int vanta$depthPicture(int framebuffer, int attachment, int what) {
		var target = Minecraft.getInstance().getMainRenderTarget();
		long key = ((long) System.identityHashCode(target.getDepthTexture()) << 32 ^ (long) framebuffer << 16 ^ (long) target.width << 40 ^ target.height) * 31 + System.identityHashCode(this);
		return DriverAnswers.ask(27, key, () -> GL45.glGetNamedFramebufferAttachmentParameteri(framebuffer, attachment, what));
	}
}
