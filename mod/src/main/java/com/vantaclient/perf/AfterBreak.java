package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.minecraft.client.Minecraft;

import java.lang.management.ManagementFactory;

/**
 * Compares the FPS before you leave the game (minimised, another window) with the FPS after you are back, and writes
 * down what else the PC was busy with when they stay lower. Only a line in the log; it changes nothing.
 */
public final class AfterBreak {
	private AfterBreak() {}

	private static final com.sun.management.OperatingSystemMXBean PC = ManagementFactory.getOperatingSystemMXBean() instanceof com.sun.management.OperatingSystemMXBean b ? b : null;
	private static final int SETTLE = 6, COUNT = 10, ENOUGH = 10;
	private static int ticks, played, back = -1, sum;
	private static double usual, before;

	/** Every client tick; works once a second. */
	public static void tick(Minecraft mc) {
		if (++ticks % 20 != 0) return;
		if (mc.level == null) { played = 0; back = -1; usual = before = 0; return; }
		if (!mc.isWindowActive()) {
			if (played >= ENOUGH && before == 0) before = usual;
			back = 0;
			return;
		}
		if (mc.screen != null) return; // the game menu opens by itself; it counts from when you play again
		if (back >= 0 && before > 0) {
			if (++back == SETTLE && PC != null) { PC.getCpuLoad(); PC.getProcessCpuLoad(); sum = 0; }
			if (back > SETTLE) sum += mc.getFps();
			if (back == SETTLE + COUNT) {
				int now = sum / COUNT;
				if (now < before * 0.75) VantaClient.LOG.info("Vanta: {} FPS after the break instead of about {}, limit {}, {}, graphics card used by others: {}", now, Math.round(before), mc.getFramerateLimitTracker().getFramerateLimit(),
						PC == null ? "" : "processor " + percent(PC.getCpuLoad()) + " busy (the game " + percent(PC.getProcessCpuLoad()) + ")", GpuOthers.seen());
				before = 0;
				back = -1;
				played = 0;
				usual = 0;
			}
			return;
		}
		back = -1;
		int fps = mc.getFps();
		usual = played++ == 0 ? fps : usual + (fps - usual) * 0.1;
	}

	private static String percent(double part) { return part < 0 ? "?" : Math.round(part * 100) + " %"; }
}
