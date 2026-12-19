package com.vantabench;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.InactivityFpsLimit;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

/**
 * Developer frame-time benchmark, the same with or without Vanta installed. Only active with
 * -Dvantabench.out=<file>. Opens (or first creates) the world "vantabench" from a fixed seed,
 * turns the camera at a constant speed, warms up, then records every frame's duration and writes
 * average FPS, 1% / 0.1% lows, frame-time spread, GC pauses, heap and CPU use to the file.
 */
public final class Bench implements ClientModInitializer {
	public static final String OUT = System.getProperty("vantabench.out");
	public static final boolean ON = OUT != null;
	private static final Logger LOG = LoggerFactory.getLogger("VantaBench");
	private static final String WORLD = "vantabench";
	private static final double WARM_S = Double.parseDouble(System.getProperty("vantabench.warm", "35"));
	private static final double MEASURE_S = Double.parseDouble(System.getProperty("vantabench.seconds", "45"));
	private static final double TURN_DEG_PER_S = 18; // one full turn every 20 s

	private static int step, wait;
	private static long t0, measureStart, lastFrame;
	private static long[] frames = new long[200_000];
	private static int n;
	private static long gcCount0, gcTime0;
	private static double cpuSum;
	private static int cpuN;
	private static long heapMax;
	private static long lastSample;

	@Override
	public void onInitializeClient() {
		if (ON) LOG.info("Vanta bench: armed, results go to {}", OUT);
	}

	/** Every frame (start of Minecraft.runTick). */
	public static void frame(Minecraft mc) {
		long now = System.nanoTime();
		if (t0 == 0 || mc.player == null) { lastFrame = now; return; }
		double s = (now - t0) / 1e9;
		float yaw = (float) ((s * TURN_DEG_PER_S) % 360.0);
		mc.player.setYRot(yaw);
		mc.player.yRotO = yaw;
		mc.player.setYHeadRot(yaw);
		mc.player.setXRot(5f);
		mc.player.xRotO = 5f;
		if (measureStart != 0 && n < frames.length) frames[n++] = now - lastFrame;
		lastFrame = now;
		if (measureStart != 0 && now - lastSample > 1_000_000_000L) {
			lastSample = now;
			var os = ManagementFactory.getOperatingSystemMXBean();
			if (os instanceof com.sun.management.OperatingSystemMXBean sun) {
				double l = sun.getProcessCpuLoad();
				if (l >= 0) { cpuSum += l; cpuN++; }
			}
			heapMax = Math.max(heapMax, Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory());
		}
	}

	/** Every client tick: drives the run. */
	public static void tick(Minecraft mc) {
		if (wait > 0) { wait--; return; }
		try {
			switch (step) {
				case 0 -> {
					if (mc.screen instanceof TitleScreen && mc.getOverlay() == null) { step = 1; wait = 40; }
				}
				case 1 -> {
					String server = System.getProperty("vantabench.server");
					if (server != null) {
						LOG.info("Vanta bench: joining server {}", server);
						net.minecraft.client.gui.screens.ConnectScreen.startConnecting(mc.screen, mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(server),
								new net.minecraft.client.multiplayer.ServerData("Vanta bench", server, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false, null);
					} else if (mc.getLevelSource().levelExists(WORLD)) {
						LOG.info("Vanta bench: opening the saved world");
						mc.createWorldOpenFlows().openWorld(WORLD, () -> {});
					} else {
						LOG.info("Vanta bench: creating the world (fixed seed)");
						var data = WorldDataConfiguration.DEFAULT;
						LevelSettings settings = new LevelSettings(WORLD, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data);
						mc.createWorldOpenFlows().createFreshLevel(WORLD, settings, new WorldOptions(8675309L, false, false), WorldPresets::createNormalWorldDimensions, mc.screen);
					}
					step = 2;
				}
				case 2 -> {
					if (mc.player != null && mc.level != null && mc.screen == null) {
						mc.options.enableVsync().set(false);
						mc.options.framerateLimit().set(260); // "Unlimited"
						mc.options.inactivityFpsLimit().set(InactivityFpsLimit.MINIMIZED);
						mc.options.pauseOnLostFocus = false;
						mc.options.hideGui = false;
						mc.player.connection.sendCommand("time set 6000");
						mc.player.connection.sendCommand("weather clear 100000");
						mc.player.connection.sendCommand("tp @s 0 ~ 0");
						int crowd = Integer.getInteger("vantabench.entities", 0);
						if (crowd > 0) {
							// the same crowd every run: old ones removed, then animals that walk around and villagers that stand still
							mc.player.connection.sendCommand("kill @e[type=!player]");
							for (int i = 0; i < crowd; i++) {
								double a = i * 2.399963, d = 4 + (i % 12) * 1.5; // golden-angle spiral around you
								String type = i % 3 == 0 ? "villager" : i % 3 == 1 ? "cow" : "sheep";
								String nbt = type.equals("villager") ? " {NoAI:1b,PersistenceRequired:1b}" : " {PersistenceRequired:1b}";
								mc.player.connection.sendCommand(String.format(java.util.Locale.ROOT, "execute at @s run summon minecraft:%s ~%.1f ~2 ~%.1f%s", type, Math.cos(a) * d, Math.sin(a) * d, nbt));
							}
							LOG.info("Vanta bench: spawned {} entities", crowd);
						}
						setHud(System.getProperty("vantabench.hud"));
						t0 = System.nanoTime();
						LOG.info("Vanta bench: in the world, warming up {} s", WARM_S);
						step = 3;
					}
				}
				case 3 -> {
					if ((System.nanoTime() - t0) / 1e9 >= WARM_S) {
						mc.player.connection.sendCommand("time set 6000");
						long[] gc = gc();
						gcCount0 = gc[0];
						gcTime0 = gc[1];
						measureStart = System.nanoTime();
						lastSample = 0;
						LOG.info("Vanta bench: measuring {} s", MEASURE_S);
						step = 4;
					}
				}
				case 4 -> {
					if ((System.nanoTime() - measureStart) / 1e9 >= MEASURE_S) {
						write(mc);
						step = 5;
						wait = 20;
					}
				}
				case 5 -> {
					LOG.info("Vanta bench: DONE");
					mc.stop();
					step = 6;
				}
				default -> {}
			}
		} catch (Exception e) {
			LOG.error("Vanta bench: failed", e);
			step = 5;
		}
	}

	private static long[] gc() {
		long c = 0, t = 0;
		for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) {
			// ZGC reports its concurrent cycles as a separate bean: only count the stop-the-world pauses
			if (b.getName().contains("Cycles")) continue;
			c += Math.max(0, b.getCollectionCount());
			t += Math.max(0, b.getCollectionTime());
		}
		return new long[]{c, t};
	}

	/** "none" turns every Vanta HUD module off, a comma list turns exactly those on (Vanta only). */
	private static void setHud(String spec) {
		if (spec == null) return;
		try {
			Class<?> hud = Class.forName("com.vantaclient.hud.Hud");
			List<?> mods = (List<?>) hud.getField("MODULES").get(null);
			List<String> want = spec.equals("none") ? List.of() : Arrays.asList(spec.split(","));
			for (Object m : mods) {
				String id = (String) m.getClass().getField("id").get(m);
				m.getClass().getField("enabled").setBoolean(m, want.contains(id));
			}
			LOG.info("Vanta bench: Vanta HUD modules on: {}", want);
		} catch (ClassNotFoundException e) {
			LOG.info("Vanta bench: Vanta is not installed");
		} catch (Exception e) {
			LOG.warn("Vanta bench: could not set the HUD: {}", e.toString());
		}
	}

	private static void write(Minecraft mc) throws Exception {
		long elapsed = System.nanoTime() - measureStart;
		long[] ft = Arrays.copyOf(frames, n);
		double[] ms = new double[n];
		double sum = 0;
		for (int i = 0; i < n; i++) { ms[i] = ft[i] / 1e6; sum += ms[i]; }
		double mean = sum / n;
		double var = 0;
		for (double v : ms) var += (v - mean) * (v - mean);
		double[] sorted = ms.clone();
		Arrays.sort(sorted);
		long[] gc = gc();
		JsonObject o = new JsonObject();
		o.addProperty("label", System.getProperty("vantabench.label", ""));
		o.addProperty("frames", n);
		o.addProperty("seconds", elapsed / 1e9);
		o.addProperty("avgFps", n / (elapsed / 1e9));
		o.addProperty("low1Fps", 1000.0 / tailMean(sorted, 0.01));
		o.addProperty("low01Fps", 1000.0 / tailMean(sorted, 0.001));
		o.addProperty("frameMsAvg", mean);
		o.addProperty("frameMsStdev", Math.sqrt(var / n));
		o.addProperty("frameMsP99", sorted[(int) Math.min(n - 1, Math.floor(n * 0.99))]);
		o.addProperty("frameMsMax", sorted[n - 1]);
		o.addProperty("spikesOver33ms", Arrays.stream(ms).filter(v -> v > 33.3).count());
		o.addProperty("gcPauses", gc[0] - gcCount0);
		o.addProperty("gcPauseMs", gc[1] - gcTime0);
		o.addProperty("heapMaxMb", heapMax / 1048576);
		o.addProperty("processCpuPct", cpuN == 0 ? -1 : 100 * cpuSum / cpuN);
		o.addProperty("renderDistance", mc.options.renderDistance().get());
		o.addProperty("window", mc.getWindow().getWidth() + "x" + mc.getWindow().getHeight());
		o.addProperty("java", System.getProperty("java.version"));
		JsonArray gcs = new JsonArray();
		ManagementFactory.getGarbageCollectorMXBeans().forEach(b -> gcs.add(b.getName()));
		o.add("gcNames", gcs);
		JsonArray jvm = new JsonArray();
		ManagementFactory.getRuntimeMXBean().getInputArguments().stream().filter(a -> a.startsWith("-XX") || a.startsWith("-Xm")).forEach(jvm::add);
		o.add("jvmArgs", jvm);
		o.addProperty("mods", FabricLoader.getInstance().getAllMods().size());
		o.addProperty("vanta", FabricLoader.getInstance().isModLoaded("vanta"));
		Files.writeString(Path.of(OUT), new GsonBuilder().setPrettyPrinting().create().toJson(o));
		LOG.info("Vanta bench: {} frames, avg {} fps, 1% low {} fps", n, Math.round(n / (elapsed / 1e9)), Math.round(1000.0 / tailMean(sorted, 0.01)));
	}

	/** Mean of the slowest fraction of frames, in ms. */
	private static double tailMean(double[] sortedAsc, double frac) {
		int k = Math.max(1, (int) Math.round(sortedAsc.length * frac));
		double s = 0;
		for (int i = sortedAsc.length - k; i < sortedAsc.length; i++) s += sortedAsc[i];
		return s / k;
	}
}
