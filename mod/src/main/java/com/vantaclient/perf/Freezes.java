package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.Minecraft;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.net.URI;
import java.nio.file.Path;
import java.security.CodeSource;
import java.util.List;
import java.util.Locale;

/**
 * Finds out what a freeze was. When the game hangs for more than {@value #LIMIT_MS} ms in a world, a
 * small helper thread looks at what the render thread is doing right then, and the log gets one
 * line: how long it took, how much of it was Java's memory clean-up, and which mod was busy.
 * Costs nothing while the game runs smoothly (one time stamp per frame).
 */
public final class Freezes {
	private Freezes() {}

	private static final int LIMIT_MS = 80;
	private static final List<GarbageCollectorMXBean> GCS = ManagementFactory.getGarbageCollectorMXBeans();
	private static volatile long last;
	private static volatile StackTraceElement[] caught;
	private static Thread render;
	private static long gcBefore, lastLog;
	private static int skipped;

	private static long gcTime() {
		long t = 0;
		for (GarbageCollectorMXBean b : GCS) if (!b.getName().contains("Concurrent")) t += Math.max(0, b.getCollectionTime());
		return t;
	}

	// ---- FPS far below what this session normally reaches, for seconds: no single frame is a freeze then
	private static final long SPAN = 2_000_000_000L;
	private static long spanStart, lastSlowLog;
	private static int spanFrames, slowSpans;
	private static double usual; // frames per second in normal spans
	private static volatile boolean watch;
	private static final java.util.Map<String, Integer> SEEN = new java.util.concurrent.ConcurrentHashMap<>();

	private static void slowStretch(Minecraft mc, long now) {
		spanFrames++;
		if (spanStart == 0) { spanStart = now; spanFrames = 0; return; }
		if (now - spanStart < SPAN) return;
		double fps = spanFrames * 1e9 / (now - spanStart);
		spanStart = now;
		spanFrames = 0;
		boolean chat = mc.screen instanceof net.minecraft.client.gui.screens.ChatScreen; // open for a few seconds only: noticed sooner
		if (usual > 0 && fps < usual * (chat ? 0.6 : 0.4)) {
			if (++slowSpans > 15) { // half a minute: not a slow moment but how it runs now (shaders on, a frame limit)
				usual = fps;
				slowSpans = 0;
				watch = false;
				SEEN.clear();
				return;
			}
			watch = true; // the helper thread now notes what the game is busy with
			if (slowSpans >= (chat ? 2 : 3) && now - lastSlowLog > 60_000_000_000L) {
				lastSlowLog = now;
				int all = Math.max(1, SEEN.values().stream().mapToInt(i -> i).sum());
				String what = SEEN.entrySet().stream().sorted((a, b) -> b.getValue() - a.getValue()).limit(4).map(e -> 100 * e.getValue() / all + "% " + e.getKey()).collect(java.util.stream.Collectors.joining(", "));
				VantaClient.LOG.info("Vanta slow: {} FPS instead of about {}, limit {}, screen {}, busy: {}", Math.round(fps), Math.round(usual), mc.getFramerateLimitTracker().getFramerateLimit(),
						mc.screen == null ? "none" : mc.screen.getClass().getSimpleName(), what);
			}
			return;
		}
		slowSpans = 0;
		watch = false;
		SEEN.clear();
		usual = usual == 0 ? fps : usual * 0.9 + fps * 0.1;
	}

	/** Every drawn frame in a world (render thread). */
	public static void frame(Minecraft mc) {
		if (!mc.isWindowActive()) { // another window is in front: the game slows itself down on purpose
			pause();
			return;
		}
		long now = System.nanoTime(), before = last;
		if (render == null) start();
		last = now;
		if (before == 0) { spanStart = 0; return; }
		slowStretch(mc, now);
		long ms = (now - before) / 1_000_000;
		if (ms < LIMIT_MS) return;
		StackTraceElement[] st = caught;
		caught = null;
		long gc = gcTime(), gcMs = gc - gcBefore;
		gcBefore = gc;
		if (ms > 10_000 || mc.level == null) return; // loading, or the window was minimised
		if (now - lastLog < 2_000_000_000L) { skipped++; return; }
		lastLog = now;
		VantaClient.LOG.info("Vanta freeze: {} ms{}{}{}", ms, gcMs > 5 ? ", of it " + Math.min(ms, gcMs) + " ms memory clean-up" : "",
				st == null ? "" : ", busy: " + busy(st), skipped > 0 ? " (+" + skipped + " more just before)" : "");
		skipped = 0;
	}

	/** Not drawing a world (menus, loading): the next frame starts fresh. */
	public static void pause() { last = 0; }

	private static void start() {
		render = Thread.currentThread();
		gcBefore = gcTime();
		Thread t = new Thread(() -> {
			long seen = 0;
			while (true) {
				try {
					Thread.sleep(25);
				} catch (InterruptedException e) {
					return;
				}
				long f = last;
				if (f == 0) continue;
				if (watch && SEEN.size() < 200) SEEN.merge(busy(render.getStackTrace()), 1, Integer::sum);
				if (f != seen && System.nanoTime() - f > (LIMIT_MS - 25) * 1_000_000L) {
					seen = f;
					caught = render.getStackTrace();
				}
				// between freezes, keep the clean-up counter fresh so only this freeze's share is counted
				if (System.nanoTime() - f < 20_000_000L) gcBefore = gcTime();
			}
		}, "Vanta freeze finder");
		t.setDaemon(true);
		t.start();
	}

	/** The first mod in the stack, and the method the thread was in. */
	private static String busy(StackTraceElement[] st) {
		if (st.length == 0) return "unknown";
		String mod = null;
		for (StackTraceElement e : st) {
			String c = e.getClassName();
			if (c.startsWith("java.") || c.startsWith("jdk.") || c.startsWith("sun.") || c.startsWith("org.lwjgl") || c.startsWith("com.mojang") || c.startsWith("com.vantaclient.perf.Freezes")) continue;
			if (c.startsWith("net.minecraft")) {
				// a handler another mod put into Minecraft carries its name: handler$abc000$modid$name
				String[] p = e.getMethodName().split("\\$");
				if (p.length >= 4) { mod = p[2]; break; }
				continue;
			}
			mod = modOf(c);
			if (mod != null) break;
		}
		StackTraceElement top = st[0];
		return (mod == null ? "Minecraft" : mod) + String.format(Locale.ROOT, " (%s.%s)", top.getClassName(), top.getMethodName());
	}

	private static String modOf(String className) {
		try {
			CodeSource src = Class.forName(className, false, Freezes.class.getClassLoader()).getProtectionDomain().getCodeSource();
			if (src == null) return null;
			Path jar = Path.of(URI.create(src.getLocation().toString()));
			for (ModContainer m : FabricLoader.getInstance().getAllMods()) {
				if (m.getOrigin().getKind() == net.fabricmc.loader.api.metadata.ModOrigin.Kind.PATH && m.getOrigin().getPaths().contains(jar)) {
					String id = m.getMetadata().getId();
					return id.equals("fabricloader") || id.equals("ixeris") ? null : m.getMetadata().getName();
				}
			}
			return jar.getFileName().toString();
		} catch (Throwable t) {
			return null;
		}
	}
}
