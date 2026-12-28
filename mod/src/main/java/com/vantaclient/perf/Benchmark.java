package com.vantaclient.perf;

import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.gamerules.GameRules;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.util.Arrays;

/**
 * The in-game 30-second benchmark (Vanta menu > Performance). The camera turns at a constant speed
 * so every run looks at the same scenery, every frame's duration is recorded, and the result
 * (average FPS, 1% and 0.1% lows, frame-time spread, stutters, GC pauses) goes to chat and to the
 * Performance page. Opening any screen (Esc, inventory) cancels it.
 */
public final class Benchmark {
	private Benchmark() {}

	private static final double MEASURE_S = 30, TURN_DEG_PER_S = 18;
	private static double warmS = 5;
	private static boolean pending;
	/** True when the benchmark opened its own world: it is left and deleted afterwards. */
	private static boolean ownWorld;
	private static final String WORLD = "Vanta Benchmark";
	private static boolean running;
	private static long t0, measureStart, last;
	private static final long[] frames = new long[100_000];
	private static int n;
	private static float startYaw, startPitch;
	private static long gcCount0, gcTime0;
	public static String lastResult;
	/** What to do on the next tick: 0 nothing, 1 reopen the menu, 2 leave and delete the test world, then reopen it. */
	private static int after;

	/** Game tick (from MinecraftMixin). */
	public static void tick(Minecraft mc) {
		if (running && mc.level == null) { running = false; ownWorld = false; } // thrown out of the server in the middle of it
		int a = after;
		if (a == 0) return;
		after = 0;
		if (a == 2) {
			com.vantaclient.compat.World.leave(mc, Component.literal("Vanta benchmark finished")); // what the pause menu's Save and Quit does
			try (var access = mc.getLevelSource().createAccess(WORLD)) {
				access.deleteLevel();
			} catch (Exception e) {
				// the world stays; the next run reuses it
			}
			mc.setScreen(new com.vantaclient.screen.VantaMenuScreen(new net.minecraft.client.gui.screens.TitleScreen(), com.vantaclient.screen.VantaMenuScreen.Page.PERFORMANCE));
		} else if (mc.player != null) {
			mc.setScreen(new com.vantaclient.screen.VantaMenuScreen(null, com.vantaclient.screen.VantaMenuScreen.Page.PERFORMANCE));
		}
	}

	public static boolean running() { return running; }

/**
	 * From the menu: in a world it starts right away; elsewhere (title screen) it opens the
	 * "Vanta Benchmark" world (made once, fixed seed, creative) and starts when that has loaded.
	 */
	public static void startAnywhere(Minecraft mc) {
		if (mc.player != null) { ownWorld = false; warmS = 5; start(); return; }
		pending = true;
		ownWorld = true;
		warmS = 12; // chunks are still loading right after a world opens
		try {
			if (mc.getLevelSource().levelExists(WORLD)) {
				mc.createWorldOpenFlows().openWorld(WORLD, () -> { pending = false; ownWorld = false; });
			} else {
				String name = WORLD;
				var data = net.minecraft.world.level.WorldDataConfiguration.DEFAULT;
				net.minecraft.world.level.LevelSettings settings = new LevelSettings(name, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data); // one line: the 26.3 build rewrites it
				mc.createWorldOpenFlows().createFreshLevel(name, settings, new net.minecraft.world.level.levelgen.WorldOptions(8675309L, false, false),
						net.minecraft.world.level.levelgen.presets.WorldPresets::createNormalWorldDimensions, mc.screen);
			}
		} catch (Exception e) {
			pending = false;
		}
	}

	public static void start() {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null || running) return;
		running = true;
		n = 0;
		t0 = System.nanoTime();
		measureStart = 0;
		last = t0;
		startYaw = mc.player.getYRot();
		startPitch = mc.player.getXRot();
		say(mc, Component.literal("[Vanta] Benchmark: " + (int) warmS + " s warm-up, then 30 s of measuring. Don't touch the mouse; Esc cancels.").withStyle(ChatFormatting.GRAY));
	}

	/** Every frame, from the HUD hook. */
	public static void frame(Minecraft mc, GuiGraphics g) {
		if (pending && mc.player != null && mc.screen == null) {
			pending = false;
			// only in its own world: if that didn't open and you joined another one, nothing starts there
			if (mc.getSingleplayerServer() != null && WORLD.equals(mc.getSingleplayerServer().getWorldData().getLevelName())) start();
			else ownWorld = false;
		}
		if (!running) return;
		long now = System.nanoTime();
		if (mc.player == null || mc.screen != null) { stop(mc, "cancelled"); return; }
		double s = (now - t0) / 1e9;
		float yaw = (float) (startYaw + s * TURN_DEG_PER_S);
		mc.player.setYRot(yaw);
		mc.player.yRotO = yaw;
		mc.player.setXRot(5f);
		mc.player.xRotO = 5f;
		if (measureStart == 0 && s >= warmS) {
			measureStart = now;
			long[] gc = gc();
			gcCount0 = gc[0];
			gcTime0 = gc[1];
		} else if (measureStart != 0 && n < frames.length) {
			frames[n++] = now - last;
		}
		last = now;
		String label = measureStart == 0 ? String.format("Warming up %.0f s", Math.ceil(warmS - s)) : String.format("Measuring %.0f s", Math.ceil(MEASURE_S - (now - measureStart) / 1e9));
		String text = "Vanta benchmark: " + label;
		g.drawString(mc.font, text, g.guiWidth() - mc.font.width(text) - 6, 6, 0xFFFFFFFF, true); // top right
		if (measureStart != 0 && (now - measureStart) / 1e9 >= MEASURE_S) finish(mc, now);
	}

	private static void finish(Minecraft mc, long now) {
		double secs = (now - measureStart) / 1e9;
		double[] ms = new double[n];
		double sum = 0;
		for (int i = 0; i < n; i++) { ms[i] = frames[i] / 1e6; sum += ms[i]; }
		double mean = sum / Math.max(1, n), var = 0;
		for (double v : ms) var += (v - mean) * (v - mean);
		double[] sorted = ms.clone();
		Arrays.sort(sorted);
		long stutters = Arrays.stream(ms).filter(v -> v > Math.max(33.3, mean * 3)).count();
		long[] gc = gc();
		lastResult = String.format("%.0f FPS avg · 1%% low %.0f · 0.1%% low %.0f · frame time %.2f ± %.2f ms · %d stutters · GC %d pauses (%d ms)",
				n / secs, 1000 / tail(sorted, 0.01), 1000 / tail(sorted, 0.001), mean, Math.sqrt(var / Math.max(1, n)), stutters, gc[0] - gcCount0, gc[1] - gcTime0);
		say(mc, Component.literal("[Vanta] " + lastResult).withStyle(ChatFormatting.AQUA));
		stop(mc, null);
	}

	private static void stop(Minecraft mc, String why) {
		running = false;
		// afterwards: back to the Performance page; a world the benchmark opened is left and deleted
		boolean leave = ownWorld;
		ownWorld = false;
		after = leave ? 2 : why == null ? 1 : 0; // done on the next game tick, never in the middle of drawing a frame
		if (mc.player != null) {
			mc.player.setXRot(startPitch);
			mc.player.xRotO = startPitch;
			if (why != null) say(mc, Component.literal("[Vanta] Benchmark " + why + ".").withStyle(ChatFormatting.GRAY));
		}
	}

	private static void say(Minecraft mc, Component c) { mc.gui.getChat().addMessage(c); }

	private static double tail(double[] asc, double frac) {
		if (asc.length == 0) return 1000;
		int k = Math.max(1, (int) Math.round(asc.length * frac));
		double s = 0;
		for (int i = asc.length - k; i < asc.length; i++) s += asc[i];
		return s / k;
	}

	private static long[] gc() {
		long c = 0, t = 0;
		for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) {
			if (b.getName().contains("Cycles")) continue; // ZGC's concurrent cycles are not pauses
			c += Math.max(0, b.getCollectionCount());
			t += Math.max(0, b.getCollectionTime());
		}
		return new long[]{c, t};
	}
}
