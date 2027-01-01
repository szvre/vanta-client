package com.vantaclient.perf;

/**
 * Skyboxify before 3.6 adds the sky to its list in every frame, but empties the list only when the sky is really
 * drawn. Under water Sodium skips the sky, so a few seconds of swimming collected thousands of skies, and coming out
 * drew them all in one frame: the picture stood still for 40 to 700 ms. Only the newest frame's skies are kept now.
 */
public final class SkyFrames {
	private SkyFrames() {}

	public static long now;
}
