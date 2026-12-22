package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverAnswers;
import org.lwjgl.opengl.GL45;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** What kind of depth buffer the game draws into; see {@link VoxyRenderMixin}. */
@Pseudo
@Mixin(targets = "me.cortex.voxy.client.core.AbstractRenderPipeline", remap = false)
public abstract class VoxyPipelineMixin {
	@Redirect(method = "initDepthStencil", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL45;glGetNamedFramebufferAttachmentParameteri(III)I"), require = 0, remap = false)
	private int vanta$attachment(int framebuffer, int attachment, int what, int a, int b, int c, int d, int e, int f) {
		long key = (((long) System.identityHashCode(this) << 32) ^ ((long) framebuffer << 40) ^ ((long) attachment << 8) ^ what) * 31 + (((long) c << 40) ^ ((long) d << 20) ^ e);
		return DriverAnswers.ask(26, key, () -> GL45.glGetNamedFramebufferAttachmentParameteri(framebuffer, attachment, what));
	}
}
