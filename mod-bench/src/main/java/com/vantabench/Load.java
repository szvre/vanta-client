package com.vantabench;

import org.lwjgl.opengl.GL11C;
import org.lwjgl.opengl.GL30C;
import org.lwjgl.opengl.GL45C;

/** Extra work for the graphics card in every frame (-Dvantabench.load=number of full 1440p copies), to run as slowly as on a weak card. */
public final class Load {
	private Load() {}
	private static final int N = Integer.getInteger("vantabench.load", 0), W = 2560, H = 1440;
	private static int[] fb;

	public static void draw() {
		if (N == 0) return;
		if (fb == null) {
			fb = new int[2];
			for (int i = 0; i < 2; i++) {
				int t = GL45C.glCreateTextures(GL11C.GL_TEXTURE_2D);
				GL45C.glTextureStorage2D(t, 1, GL30C.GL_RGBA16F, W, H);
				fb[i] = GL45C.glCreateFramebuffers();
				GL45C.glNamedFramebufferTexture(fb[i], GL30C.GL_COLOR_ATTACHMENT0, t, 0);
			}
		}
		boolean sc = GL11C.glIsEnabled(GL11C.GL_SCISSOR_TEST);
		GL11C.glDisable(GL11C.GL_SCISSOR_TEST);
		for (int i = 0; i < N; i++) GL45C.glBlitNamedFramebuffer(fb[i & 1], fb[1 - (i & 1)], 0, 0, W, H, 1, 1, W, H, GL11C.GL_COLOR_BUFFER_BIT, GL11C.GL_LINEAR);
		if (sc) GL11C.glEnable(GL11C.GL_SCISSOR_TEST);
	}
}
