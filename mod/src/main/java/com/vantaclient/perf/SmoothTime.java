package com.vantaclient.perf;

/**
 * Minecraft moves everything between two ticks by the time since the last frame, counted in whole milliseconds. At
 * 500 FPS a frame takes 2 ms, so the steps come out as 1, 2 or 3: walking looks uneven although the FPS are high.
 * This gives the same time in nanoseconds. The sum stays the same, so the game runs exactly as fast as before.
 */
public final class SmoothTime {
	private static final boolean OFF = Boolean.getBoolean("vanta.smoothTime.off");
	private static final double FAR = 2.5; // ms
	private long last;
	private double ahead; // ms given out more than Minecraft has counted

	/** @param ticks Minecraft's own step; @param tick milliseconds per tick */
	public float exact(float ticks, float tick) {
		return exact(ticks, tick, System.nanoTime());
	}

	float exact(float ticks, float tick, long now) {
		double own = (double) ticks * tick, passed = (now - last) / 1e6;
		boolean first = last == 0;
		last = now;
		if (OFF || first || !(tick > 0)) return ticks;
		double next = ahead + passed - own;
		// a replay or another mod sets the time itself, or the clock was put on: Minecraft's own step counts then
		if (Math.abs(next) > FAR) {
			double step = Math.max(0, own - ahead);
			ahead += step - own;
			return (float) (step / tick);
		}
		ahead = next;
		return (float) (passed / tick);
	}
}
