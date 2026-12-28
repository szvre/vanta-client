package com.vantaclient.mixin.boost;

import com.vantaclient.perf.IndirectDraws;
import org.lwjgl.opengl.GL11C;
import org.lwjgl.opengl.GL32C;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** 26.1 version: Sodium still makes the draw call itself here. Its lists go through {@link IndirectDraws} while that is on. */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.gl.device.GLRenderDevice$ImmediateDrawCommandList", remap = false)
public abstract class SodiumDrawMixin {
	@Redirect(method = "multiDrawElementsBaseVertex", at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL32C;nglMultiDrawElementsBaseVertex(IJIJIJ)V"), require = 0, remap = false)
	private void vanta$indirect(int mode, long counts, int type, long offsets, int size, long vertices) {
		int shift = type == GL11C.GL_UNSIGNED_INT ? 2 : type == GL11C.GL_UNSIGNED_SHORT ? 1 : 0;
		if (IndirectDraws.enabled && IndirectDraws.draw(offsets, counts, vertices, size, mode, type, shift)) return;
		GL32C.nglMultiDrawElementsBaseVertex(mode, counts, type, offsets, size, vertices);
	}
}
