package com.vantabench;

import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** -Dvantabench.joined=true: a line for every second after joining: FPS, slowest frame, and which threads used the processor. */
final class Joined {
	private Joined() {}
	private static final boolean ON = Boolean.getBoolean("vantabench.joined");
	private static final com.sun.management.ThreadMXBean TH = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
	private static final com.sun.management.OperatingSystemMXBean OS = (com.sun.management.OperatingSystemMXBean) ManagementFactory.getOperatingSystemMXBean();
	private static volatile long frames, worst;
	private static long prev;
	private static boolean started;

	static void frame(long now) {
		if (!ON) return;
		if (prev != 0) { frames++; if (now - prev > worst) worst = now - prev; }
		prev = now;
		if (started) return;
		started = true;
		Thread t = new Thread(Joined::run, "joined");
		t.setDaemon(true);
		t.setPriority(Thread.MAX_PRIORITY);
		t.start();
	}

	private static void run() {
		StringBuilder out = new StringBuilder("sec fps worstMs | system% | cores used by: jit(total) gc-ms, then thread groups\n");
		Map<Long, Long> cpu = new HashMap<>();
		long jit = 0, all = OS.getProcessCpuTime(), last = System.nanoTime(), f0 = frames;
		try {
			for (int s = 0; s < Integer.getInteger("vantabench.joinedSec", 75); s++) {
				Thread.sleep(1000);
				long now = System.nanoTime();
				double span = now - last;
				last = now;
				long f = frames, w = worst;
				worst = 0;
				Map<String, Double> groups = new HashMap<>();
				double named = 0;
				long[] ids = TH.getAllThreadIds();
				long[] times = TH.getThreadCpuTime(ids);
				var infos = TH.getThreadInfo(ids);
				for (int i = 0; i < ids.length; i++) {
					if (infos[i] == null || times[i] < 0) continue;
					long before = cpu.getOrDefault(ids[i], s == 0 ? times[i] : 0L);
					cpu.put(ids[i], times[i]);
					double used = (times[i] - before) / span;
					named += used;
					if (used > 0.02) groups.merge(infos[i].getThreadName().replaceAll("[\\d#]+", "#"), used, Double::sum);
				}
				long a = OS.getProcessCpuTime();
				double proc = (a - all) / span;
				all = a;
				out.append(String.format(Locale.ROOT, "%2d %4.0f %5.1f | %3.0f | jvm %.1f |", s + 1, (f - f0) / (span / 1e9), w / 1e6, 100 * OS.getCpuLoad(), proc - named));
				f0 = f;
				groups.entrySet().stream().sorted((x, y) -> Double.compare(y.getValue(), x.getValue())).limit(7).forEach(e -> out.append(String.format(Locale.ROOT, " %s %.2f;", e.getKey(), e.getValue())));
				out.append('\n');
			}
			Files.writeString(Path.of(Bench.OUT + ".joined"), out.toString());
		} catch (Exception e) {
			e.printStackTrace();
		}
	}
}
