package com.vantaclient.hud;

import com.vantaclient.hud.modules.InfoModules;
import com.vantaclient.hud.modules.WidgetModules;
import com.vantaclient.screen.HudEditorScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.multiplayer.ClientLevel;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;

/** Owns the HUD modules and the live measurements they read (CPS, frame time, session time). */
public final class Hud {
	private Hud() {}

	public static final List<HudModule> MODULES = List.of(
			new InfoModules.Fps(),
			new InfoModules.FrameTime(),
			new WidgetModules.FrameGraph(),
			new InfoModules.Ping(),
			new InfoModules.Coords(),
			new InfoModules.Direction(),
			new InfoModules.Speed(),
			new InfoModules.Biome(),
			new WidgetModules.Cps(),
			new WidgetModules.Keystrokes(),
			new WidgetModules.Armour(),
			new WidgetModules.Potions(),
			new InfoModules.Health(),
			new InfoModules.Hunger(),
			new InfoModules.Target(),
			new InfoModules.Clock(),
			new InfoModules.GameTime(),
			new InfoModules.SessionTimer(),
			new InfoModules.Stopwatch(),
			new InfoModules.Memory(),
			new InfoModules.Server(),
			new InfoModules.Tps(),
			new InfoModules.Reach(),
			new InfoModules.Combo(),
			new InfoModules.Light(),
			new InfoModules.Arrows(),
			new InfoModules.Totems(),
			new InfoModules.Dimension(),
			new InfoModules.CustomText()
	);

	private static final java.util.Map<String, com.google.gson.JsonObject> DEFAULTS = new java.util.HashMap<>();

	/** Remembers every module's built-in layout (called before the saved config is loaded). */
	public static void captureDefaults() {
		for (HudModule m : MODULES) DEFAULTS.put(m.id, m.save());
	}

	/** Puts every module and vanilla element back to its built-in layout. */
	public static void resetAll() {
		for (HudModule m : MODULES) {
			com.google.gson.JsonObject d = DEFAULTS.get(m.id);
			if (d != null) m.load(d);
		}
		for (VanillaElement e : VanillaElement.values()) e.reset();
	}

	/** Resets one module's position and style, keeping it on or off. */
	public static void reset(HudModule m) {
		boolean on = m.enabled;
		com.google.gson.JsonObject d = DEFAULTS.get(m.id);
		if (d != null) m.load(d);
		m.enabled = on;
	}

	public static HudModule byId(String id) {
		for (HudModule m : MODULES) if (m.id.equals(id)) return m;
		return null;
	}

	// ---------------- clicks per second ----------------
	private static final Deque<Long> LEFT = new ArrayDeque<>();
	private static final Deque<Long> RIGHT = new ArrayDeque<>();

	public static void click(int button) {
		Deque<Long> q = button == 0 ? LEFT : button == 1 ? RIGHT : null;
		if (q == null) return;
		synchronized (q) { q.addLast(System.currentTimeMillis()); }
	}

	public static int cps(int button) {
		Deque<Long> q = button == 0 ? LEFT : RIGHT;
		long cut = System.currentTimeMillis() - 1000;
		synchronized (q) {
			while (!q.isEmpty() && q.peekFirst() < cut) q.removeFirst();
			return q.size();
		}
	}

	// ---------------- frame time (measured from real frame-to-frame time) ----------------
	private static long lastFrame;
	private static double frameMs = 16.7;

	public static double frameMs() { return frameMs; }

	/** The last 256 frame times in ms (for the frame graph). */
	private static final float[] RING = new float[256];
	private static int ringI;

	/** Frame time {@code back} frames ago (0 = the latest). */
	public static float frameAgo(int back) { return RING[(ringI - 1 - back) & 255]; }

	// ---------------- session ----------------
	private static ClientLevel lastLevel;
	private static long sessionStart = System.currentTimeMillis();

	public static long sessionMillis() { return System.currentTimeMillis() - sessionStart; }

	public static String formatDuration(long ms) {
		long s = ms / 1000;
		return String.format(java.util.Locale.ROOT, "%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60);
	}

	/** Called at the end of Minecraft's HUD drawing each frame. */
	public static void render(GuiGraphics g) {
		long now = System.nanoTime();
		if (lastFrame != 0) {
			double ms = (now - lastFrame) / 1_000_000.0;
			if (ms < 1000) frameMs = frameMs * 0.9 + ms * 0.1;
			RING[ringI++ & 255] = (float) ms;
		}
		lastFrame = now;
		renderFramesAll++;

		Minecraft mc = Minecraft.getInstance();
		if (mc.level != lastLevel) {
			if (mc.level != null && lastLevel == null) sessionStart = System.currentTimeMillis();
			lastLevel = mc.level;
			Stats.resetWorld();
		}
		com.vantaclient.perf.Benchmark.frame(mc, g);
		if (mc.options.hideGui || mc.player == null) return;
		boolean editing = mc.screen instanceof HudEditorScreen;
		// nothing on: no extra GUI layer and no work at all this frame
		if (!editing && !anyEnabled()) return;
		int sw = g.guiWidth(), sh = g.guiHeight();
		if (!noStratum) g.nextStratum();
		long t0 = System.nanoTime();
		for (HudModule m : MODULES) {
			if (!m.enabled) continue;
			try {
				m.render(g, sw, sh, editing);
			} catch (RuntimeException e) {
				// a module must never crash the game's HUD
			}
		}
		renderNanos += System.nanoTime() - t0;
		renderFrames++;
	}

	/** True when at least one module is on (28 booleans: costs nanoseconds). */
	private static boolean anyEnabled() {
		for (HudModule m : MODULES) if (m.enabled) return true;
		return false;
	}

	/** Time spent in the HUD loop (for the developer benchmark). */
	public static long renderNanos, renderFrames;
	public static boolean noStratum = Boolean.getBoolean("vanta.hud.nostratum");
	public static long renderFramesAll;
}
