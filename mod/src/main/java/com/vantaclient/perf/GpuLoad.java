package com.vantaclient.perf;

import com.sun.jna.NativeLibrary;
import com.sun.jna.Pointer;
import com.sun.jna.ptr.PointerByReference;
import com.vantaclient.VantaClient;

/**
 * How busy the graphics card really is, all programs together, from NVIDIA's own library (part of the driver).
 * With it the game waits between frames in a window only as much as Windows needs ({@link Windowed}).
 */
final class GpuLoad {
	private GpuLoad() {}

	/** Measured: up to here the desktop keeps every frame, at 94 % it starts to lose some, at 100 % most. */
	private static final double TARGET = 0.86;
	/** How much longer than its own time a frame may take, until the load is known, and where it can't be read. */
	static final double START = 0.17;

	private static volatile double stretch = START;
	private static volatile long wanted;
	private static boolean started;

	/** How much a frame is stretched, as a part of its own time. Watches the card only while this is asked for. */
	static double stretch() {
		wanted = System.nanoTime();
		if (!started) {
			started = true;
			if (System.getProperty("os.name", "").startsWith("Windows")) {
				Thread t = new Thread(GpuLoad::watch, "Vanta graphics card load");
				t.setDaemon(true);
				t.start();
			}
		}
		return stretch;
	}

	/** One step: quickly up when Windows gets too little of the card, slowly down to nothing while there is room. */
	static double next(double stretch, int percent) {
		double over = percent / 100.0 - TARGET;
		return Math.max(0, Math.min(Windowed.MOST, stretch + over * (over > 0 ? 0.6 : 0.15)));
	}

	private static void watch() {
		try {
			NativeLibrary nvml = NativeLibrary.getInstance("nvml");
			PointerByReference card = new PointerByReference();
			if (nvml.getFunction("nvmlInit_v2").invokeInt(new Object[0]) != 0 || nvml.getFunction("nvmlDeviceGetHandleByIndex_v2").invokeInt(new Object[]{0, card}) != 0) return;
			Pointer handle = card.getValue();
			var load = nvml.getFunction("nvmlDeviceGetUtilizationRates");
			int[] percent = new int[2]; // graphics, memory
			while (true) {
				Thread.sleep(250);
				if (System.nanoTime() - wanted > 1_000_000_000L) continue; // vsync, or switched off
				if (load.invokeInt(new Object[]{handle, percent}) != 0) {
					stretch = START;
					return;
				}
				stretch = next(stretch, percent[0]);
			}
		} catch (InterruptedException | RuntimeException | LinkageError e) {
			stretch = START;
			VantaClient.LOG.info("Vanta: no graphics card load to go by ({}), a small fixed limit is used in a window", e.toString());
		}
	}
}
