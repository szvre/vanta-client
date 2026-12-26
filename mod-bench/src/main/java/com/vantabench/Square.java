package com.vantabench;

import org.lwjgl.opengl.GL33C;

/** A square in the window's corner whose colour is the frame's number: a program outside counts what really reaches the screen. */
public final class Square {
	private Square() {}
	private static final boolean ON = Boolean.getBoolean("vantabench.square");
	private static int n;

	public static void draw() {
		if (!ON) return;
		int fb = GL33C.glGetInteger(GL33C.GL_DRAW_FRAMEBUFFER_BINDING);
		boolean sc = GL33C.glIsEnabled(GL33C.GL_SCISSOR_TEST);
		int[] box = new int[4];
		float[] cc = new float[4];
		GL33C.glGetIntegerv(GL33C.GL_SCISSOR_BOX, box);
		GL33C.glGetFloatv(GL33C.GL_COLOR_CLEAR_VALUE, cc);
		GL33C.glBindFramebuffer(GL33C.GL_DRAW_FRAMEBUFFER, 0);
		GL33C.glEnable(GL33C.GL_SCISSOR_TEST);
		GL33C.glScissor(0, 0, 40, 40);
		n = n + 1 & 255;
		GL33C.glClearColor(n / 255f, 0, 1, 1);
		GL33C.glClear(GL33C.GL_COLOR_BUFFER_BIT);
		GL33C.glClearColor(cc[0], cc[1], cc[2], cc[3]);
		GL33C.glScissor(box[0], box[1], box[2], box[3]);
		if (!sc) GL33C.glDisable(GL33C.GL_SCISSOR_TEST);
		GL33C.glBindFramebuffer(GL33C.GL_DRAW_FRAMEBUFFER, fb);
	}
}
