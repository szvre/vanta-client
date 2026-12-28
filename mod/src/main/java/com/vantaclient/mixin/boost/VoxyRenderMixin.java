package com.vantaclient.mixin.boost;

import com.mojang.blaze3d.opengl.GlStateManager;
import com.vantaclient.perf.DriverAnswers;
import net.minecraft.client.Minecraft;
import org.lwjgl.opengl.ARBDirectStateAccess;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL30C;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Voxy asks the driver in every frame which framebuffer, viewport and buffers are bound, to put them
 * back afterwards. {@link DriverAnswers} knows them already.
 */
@Pseudo
@Mixin(targets = "me.cortex.voxy.client.core.VoxyRenderSystem", remap = false)
public abstract class VoxyRenderMixin {
	@Unique
	private long vanta$key() {
		var target = Minecraft.getInstance().getMainRenderTarget();
		return (((long) System.identityHashCode(this) << 32) ^ ((long) target.width << 20) ^ target.height) * 31 + GlStateManager.getFrameBuffer(GL30C.GL_DRAW_FRAMEBUFFER);
	}

	@Redirect(method = "renderOpaque", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL30C;glGetIntegeri(II)I"), require = 0, remap = false)
	private int vanta$buffer(int what, int index) { return DriverAnswers.ask(index, vanta$key(), () -> GL30C.glGetIntegeri(what, index)); }

	/** Width and height of the depth picture, asked by newer Voxy versions (0.2.18 and up). */
	@Redirect(method = "renderOpaque", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/ARBDirectStateAccess;glGetTextureLevelParameteri(III)I"), require = 0, remap = false)
	private int vanta$size(int texture, int level, int what) {
		return DriverAnswers.ask(28 + (what & 1), vanta$key() * 31 + texture, () -> ARBDirectStateAccess.glGetTextureLevelParameteri(texture, level, what));
	}

	@Redirect(method = "renderOpaque", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL11;glGetInteger(I)I"), require = 0, remap = false)
	private int vanta$framebuffer(int what) { return DriverAnswers.ask(16, vanta$key(), () -> GL11.glGetInteger(what)); }

	@Redirect(method = "renderOpaque", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL11;glGetIntegerv(I[I)V"), require = 0, remap = false)
	private void vanta$viewport(int what, int[] out) { vanta$four(18, what, out); }

	@Redirect(method = "setupViewport", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL11;glGetIntegerv(I[I)V"), require = 0, remap = false)
	private void vanta$firstViewport(int what, int[] out) { vanta$four(22, what, out); }

	@Unique
	private void vanta$four(int slot, int what, int[] out) {
		long key = vanta$key();
		int[] real = new int[4];
		boolean[] have = {false};
		for (int i = 0; i < 4; i++) {
			int n = i;
			out[i] = DriverAnswers.ask(slot + i, key, () -> {
				if (!have[0]) GL11.glGetIntegerv(what, real);
				have[0] = true;
				return real[n];
			});
		}
	}
}
