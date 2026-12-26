package com.vantaclient.hud;

import com.vantaclient.hud.modules.InfoModules;
import com.vantaclient.hud.modules.MoreModules;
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
			new InfoModules.CustomText(),
			new MoreModules.PingGraph(),
			new MoreModules.Compass(),
			new MoreModules.Inventory(),
			new MoreModules.HeldCount(),
			new MoreModules.Cooldowns(),
			new MoreModules.AttackBar(),
			new MoreModules.LowDurability(),
			new MoreModules.Movement(),
			new MoreModules.LookingAt(),
			new MoreModules.Players(),
			new MoreModules.Experience(),
			new MoreModules.Angles(),
			new MoreModules.Pack()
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

	/** Switches a module on or off from the menu. One that still has its built-in place moves aside if another is there. */
	public static void toggle(HudModule m) {
		m.enabled = !m.enabled;
		com.google.gson.JsonObject d = DEFAULTS.get(m.id);
		if (!m.enabled || d == null || Math.abs(d.get("x").getAsFloat() - m.x) > 1e-4 || Math.abs(d.get("y").getAsFloat() - m.y) > 1e-4) return;
		var win = Minecraft.getInstance().getWindow();
		int sw = win.getGuiScaledWidth(), sh = win.getGuiScaledHeight(), w = m.width(true), h = m.height(true);
		int px = m.screenX(sw, true), py = m.screenY(sh, true);
		if (free(m, px, py, w, h, sw, sh)) return;
		int best = Integer.MAX_VALUE, bx = px, by = py;
		for (int i = -3; i <= (sw - w - 8) / 6; i++) {
			int x = i == -3 ? px : i == -2 ? sw - w - 4 : i == -1 ? (sw - w) / 2 : 4 + i * 6;
			for (int y = 4; y <= sh - h - 4; y += 2) {
				// as near as possible, best straight up or down; the chat and the middle of the view only when nothing else is left
				int cost = Math.abs(y - py) + (x == px ? 0 : 60 + Math.abs(x - px))
						+ (hits(x, y, w, h, 0, sh - 140, 330, 100) ? 2 * sw : 0)
						+ (hits(x, y, w, h, sw / 2 - 66, sh / 2 - 50, 132, sh / 2) ? 3 * sw : 0);
				if (cost < best && free(m, x, y, w, h, sw, sh)) { best = cost; bx = x; by = y; }
			}
		}
		if (best != Integer.MAX_VALUE) m.setScreenPos(bx, by, sw, sh, true);
	}

	private static boolean free(HudModule m, int x, int y, int w, int h, int sw, int sh) {
		// the hotbar with the hearts above it, and the crosshair
		if (hits(x, y, w, h, sw / 2 - 122, sh - 52, 244, 52) || hits(x, y, w, h, sw / 2 - 14, sh / 2 - 14, 28, 28)) return false;
		for (HudModule o : MODULES)
			if (o != m && o.enabled && hits(x, y, w, h, o.screenX(sw, true) - 2, o.screenY(sh, true) - 2, o.width(true) + 4, o.height(true) + 4)) return false;
		return true;
	}
	private static boolean hits(int x, int y, int w, int h, int ox, int oy, int ow, int oh) {
		return x < ox + ow && x + w > ox && y < oy + oh && y + h > oy;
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
		// a mod that skips one of Minecraft's HUD parts can leave our move/resize of it open
		for (VanillaElement e : VanillaElement.values()) e.end(g);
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

	/** True when at least one module is on (a few dozen booleans: costs nanoseconds). */
	private static boolean anyEnabled() {
		for (HudModule m : MODULES) if (m.enabled) return true;
		return false;
	}

	/** Time spent in the HUD loop (for the developer benchmark). */
	public static long renderNanos, renderFrames;
	public static boolean noStratum = Boolean.getBoolean("vanta.hud.nostratum");
	public static long renderFramesAll;
}
