package com.vantaclient.mixin.boost;

import com.mojang.renderpearl.api.buffers.GpuBuffer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Natural Motion Blur writes the camera's movement into the same buffer every frame, without waiting for the
 * graphics card. While the card is still working on earlier frames, those get blurred with the movement of a
 * later one: the picture stutters although the FPS are high. Here every frame gets a buffer of its own, taken
 * in turn. How the blur looks and what it costs stays the same.
 */
@Pseudo
@Mixin(targets = "net.natural.motionblur.util.ManagedUniformBuffer", remap = false)
public abstract class MotionBlurBufferMixin {
	/** More than the driver ever queues. */
	@Unique private static final int VANTA$FRAMES = Math.max(1, Integer.getInteger("vanta.blurBuffers", 8));

	@Shadow(remap = false) private GpuBuffer buffer;
	@Unique private final GpuBuffer[] vanta$turn = new GpuBuffer[VANTA$FRAMES];
	@Unique private int vanta$at;

	@Inject(method = "put", at = @At("HEAD"), require = 0, remap = false)
	private void vanta$next(CallbackInfoReturnable<GpuBuffer> cir) {
		vanta$turn[vanta$at] = buffer;
		vanta$at = (vanta$at + 1) % VANTA$FRAMES;
		buffer = vanta$turn[vanta$at]; // null the first time round: the mod then makes one
	}

	/** The mod closes the buffer it replaces. Ours come round again. */
	@Redirect(method = "put", at = @At(value = "INVOKE", target = "Lnet/natural/motionblur/util/GpuBufferUtil;closeQuietly(Lcom/mojang/renderpearl/api/buffers/GpuBuffer;)V"), require = 0, remap = false)
	private void vanta$keep(GpuBuffer old) {
		for (GpuBuffer b : vanta$turn) if (b == old) return;
		vanta$close(old);
	}

	/** Resources were reloaded, or the blur was turned off. The mod closes the current one itself. */
	@Inject(method = "reset", at = @At("HEAD"), require = 0, remap = false)
	private void vanta$reset(CallbackInfo ci) {
		for (int i = 0; i < VANTA$FRAMES; i++) {
			if (vanta$turn[i] != buffer) vanta$close(vanta$turn[i]);
			vanta$turn[i] = null;
		}
	}

	@Unique
	private static void vanta$close(GpuBuffer b) {
		if (b != null && !b.isClosed()) b.close();
	}
}
