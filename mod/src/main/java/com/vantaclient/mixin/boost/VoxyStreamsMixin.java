package com.vantaclient.mixin.boost;

import com.vantaclient.perf.DriverAnswers;
import org.lwjgl.opengl.GL11;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** Voxy waits for the GPU when a transfer buffer is full. After that its fences have to be looked at right away. */
@Pseudo
@Mixin(targets = {"me.cortex.voxy.client.core.rendering.util.DownloadStream", "me.cortex.voxy.client.core.rendering.util.UploadStream", "me.cortex.voxy.client.core.rendering.util.RawDownloadStream"}, remap = false)
public abstract class VoxyStreamsMixin {
	@Redirect(method = {"download*", "waitDiscard", "flushWaitClear", "rawUploadAddress", "free"}, at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/GL11;glFinish()V"), require = 0, remap = false)
	private void vanta$finish() {
		GL11.glFinish();
		DriverAnswers.finished();
	}
}
