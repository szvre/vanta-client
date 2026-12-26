package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;

import java.util.concurrent.locks.LockSupport;

/**
 * "Smooth picture": the game leaves Windows enough of the graphics card to show the finished pictures, in a
 * window and in fullscreen. {@link GpuPriority} does that without waiting. Only where Windows refuses it does
 * the game wait a moment between frames instead, while the card really is full ({@link GpuLoad}).
 *
 * <p>What a frame takes by itself is measured on frames without any wait: every {@link #AGAIN} a few are let
 * through on purpose. It must never be worked out from times that contain the wait: up to 1.6.7 it was (GPU
 * time stamps around a frame), and when the game was recorded or covered by another window each wait made
 * the next one longer, down to 1 FPS.
 */
public final class Windowed {
	private Windowed() {}

	private static final String TEST = System.getProperty("vanta.windowTest", ""); // for the benchmark: "off", or "wait"
	private static final boolean WINDOWS = System.getProperty("os.name", "").startsWith("Windows");

	/** The most a frame is stretched, as a part of its own time. */
	static final double MOST = 0.45;
	private static final long AGAIN = 3_000_000_000L, LONGEST = 50_000_000L;
	private static final int FREE = 32, COUNTED = 16; // the first free frames still fill the driver's queue

	private static long last, next, measuredAt;
	private static int free = FREE;
	private static double sum;
	private static double own; // nanoseconds a frame takes without a wait

	/** Before every frame. */
	public static void frame(Minecraft mc) {
		if (mc.getWindow() == null) return;
		boolean on = VantaConfig.get().windowRoom && !"off".equals(TEST);
		if (!on || !WINDOWS || !"wait".equals(TEST) && GpuPriority.lower(true) || mc.options.framerateLimit().get() < Modes.UNLIMITED || mc.options.enableVsync().get()) {
			if (!on) GpuPriority.lower(false);
			last = 0;
			own = sum = 0;
			free = FREE;
			return;
		}
		long now = System.nanoTime();
		double stretch = GpuLoad.stretch(), took = last == 0 ? 0 : now - last;
		if (free > 0) {
			if (last != 0 && free-- <= COUNTED) sum += own > 0 ? Math.min(took, own * 3) : took; // one slow frame changes little
			if (free == 0) {
				own = sum / COUNTED;
				sum = 0;
				measuredAt = next = now;
			}
		} else if (stretch < 0.01) { // the card has room: no wait, and every frame shows what one takes
			own += (Math.min(took, own * 3) - own) * 0.05;
			measuredAt = next = now;
		} else if (now - measuredAt > AGAIN) {
			free = FREE;
		} else {
			now = pace(now, Math.min(LONGEST, (long) (own * (1 + stretch))));
		}
		last = now;
	}

	private static long pace(long now, long period) {
		if (now - next > period) { // a slow frame is not made up for with a burst
			next = now + period;
			return now;
		}
		while (now < next) {
			long left = next - now;
			if (left > 700_000) LockSupport.parkNanos(left - 600_000);
			else Thread.onSpinWait();
			now = System.nanoTime();
		}
		next += period;
		return now;
	}

	private static long checked;
	private static boolean minimised;

	/** The frame limit when Minecraft thinks nobody sees the window: its own 10 is slow to come back from and loses mouse and network input. */
	public static int whileMinimised(int limit) {
		long now = System.nanoTime();
		if (now - checked > 50_000_000L) {
			checked = now;
			minimised = com.vantaclient.util.TitleBar.minimised(true);
		}
		return minimised ? Math.min(60, limit) : limit;
	}
}
