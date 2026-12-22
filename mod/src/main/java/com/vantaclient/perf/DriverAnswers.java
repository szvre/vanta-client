package com.vantaclient.perf;

import com.vantaclient.VantaClient;

import java.util.function.IntSupplier;

/**
 * Remembers answers the graphics driver gave, for mods that ask it the same things in every frame.
 *
 * <p>With NVIDIA's second core on, one such question makes the game wait until that core has caught
 * up, which costs more than the core brings. The answers only change together with the picture size,
 * the framebuffer or the renderer that asks; those form the {@code key}. While the key stays the same
 * the last answer counts, and every {@value #RECHECK} frames the driver is asked again: a question
 * whose answer turns out to be different is always passed on from then on.
 */
public final class DriverAnswers {
	private DriverAnswers() {}

	private static final int RECHECK = 120;
	private static final int SLOTS = 32;
	private static final int[] value = new int[SLOTS];
	private static final long[] key = new long[SLOTS];
	private static final long[] asked = new long[SLOTS];
	private static final boolean[] unsteady = new boolean[SLOTS];
	private static long frame = 1;
	private static boolean finished;
	/** For the developer tests: how often a remembered answer was wrong. */
	public static int wrong;

	/** Render thread, once per frame. */
	public static void nextFrame() {
		frame++;
		finished = false;
	}

	public static int ask(int slot, long k, IntSupplier driver) {
		if (!IndirectDraws.enabled || slot < 0 || slot >= SLOTS || unsteady[slot]) return driver.getAsInt();
		boolean same = asked[slot] != 0 && key[slot] == k;
		if (same && frame - asked[slot] < RECHECK + slot) return value[slot];
		int v = driver.getAsInt();
		if (same && v != value[slot]) {
			wrong++;
			unsteady[slot] = true;
			VantaClient.LOG.info("Vanta Boost: driver question {} has no steady answer, it is passed on again", slot);
		}
		value[slot] = v;
		key[slot] = k;
		asked[slot] = frame;
		return v;
	}

	/** "Has the GPU used this buffer yet?" can wait for a few frames, unless somebody waited for the GPU on purpose. */
	public static boolean skipFence() { return IndirectDraws.enabled && !finished && (frame & 3) != 0; }

	/** The GPU has caught up with everything, so fences are worth asking about right away. */
	public static void finished() { finished = true; }
}
