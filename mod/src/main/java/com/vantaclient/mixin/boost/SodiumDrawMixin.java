package com.vantaclient.mixin.boost;

import com.vantaclient.perf.IndirectDraws;
import net.caffeinemc.mods.sodium.client.gl.device.MultiDrawBatch;
import net.caffeinemc.mods.sodium.client.gl.tessellation.GlIndexType;
import org.lwjgl.opengl.GL11C;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Sends Sodium's terrain batches through {@link IndirectDraws} while that is on. */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.gl.device.GLRenderDevice$ImmediateDrawCommandList", remap = false)
public abstract class SodiumDrawMixin {
	@Inject(method = "multiDrawElementsBaseVertex", at = @At("HEAD"), cancellable = true, require = 0, remap = false)
	private void vanta$indirect(MultiDrawBatch batch, GlIndexType type, CallbackInfo ci) {
		// terrain is the only user of this call and always draws triangles
		if (IndirectDraws.enabled && IndirectDraws.draw(batch.pElementPointer, batch.pElementCount, batch.pBaseVertex, batch.size, GL11C.GL_TRIANGLES, type.getFormatId(), Integer.numberOfTrailingZeros(type.getStride()))) ci.cancel();
	}
}
