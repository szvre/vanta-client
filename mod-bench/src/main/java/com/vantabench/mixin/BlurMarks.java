package com.vantabench.mixin;

import org.lwjgl.opengl.GL32C;
import org.spongepowered.asm.mixin.*;
import org.spongepowered.asm.mixin.injection.*;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** How often the graphics card still needs the blur's numbers of 1..8 frames ago when new ones are written. */
@Pseudo
@Mixin(targets = "net.natural.motionblur.util.ManagedUniformBuffer", remap = false, priority = 900)
public abstract class BlurMarks {
	@Shadow(remap = false) @Final private String debugName;
	@Unique private static final long[] vb$fence = new long[8];
	@Unique private static final int[] vb$busy = new int[8];
	@Unique private static int vb$n, vb$frames;

	@Inject(method = "put", at = @At("HEAD"), require = 0, remap = false)
	private void vb$mark(CallbackInfoReturnable<?> cir) {
		if (!Boolean.getBoolean("vantabench.blur")) return;
		if (debugName.startsWith("Post")) { // the first blur pass of this frame has been handed over
			int i = vb$n++ % 8;
			if (vb$fence[i] != 0) GL32C.glDeleteSync(vb$fence[i]);
			vb$fence[i] = GL32C.glFenceSync(GL32C.GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
			return;
		}
		if (vb$n < 8) return;
		for (int back = 1; back <= 8; back++) if (GL32C.glClientWaitSync(vb$fence[(vb$n - back) % 8], 0, 0) == GL32C.GL_TIMEOUT_EXPIRED) vb$busy[back - 1]++;
		if (++vb$frames % 1500 == 0) {
			StringBuilder s = new StringBuilder();
			for (int b : vb$busy) s.append(' ').append(Math.round(b / 15f)).append('%');
			System.out.println("blurmark: still in use, 1..8 frames back:" + s);
			java.util.Arrays.fill(vb$busy, 0);
		}
	}
}
