package com.vantaclient.perf;

import com.vantaclient.config.VantaConfig;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.server.level.ParticleStatus;

/**
 * The Performance page's modes. Only High FPS changes anything you can see (clouds, particles,
 * entity shadows); it remembers what was there before and puts it back when another mode is picked.
 * Smooth lighting, leaves, mipmaps, render distance and shaders are never touched.
 */
public final class Modes {
	private Modes() {}
	public static final int UNLIMITED = 260; // Minecraft's "Unlimited" step

	public static boolean picked(String id) { return id.equals(VantaConfig.get().perfPreset); }

	public static boolean unlimited(Minecraft mc) {
		return mc.options.framerateLimit().get() >= UNLIMITED && !mc.options.enableVsync().get();
	}

	public static int steadyCap(Minecraft mc) {
		int hz = Math.max(60, mc.getWindow().getRefreshRate());
		return Math.max(30, Math.min(250, Math.round(hz / 10f) * 10)); // your refresh rate (the limit moves in steps of 10)
	}

	private static long hzAt;
	private static int hz = 60;

	/**
	 * The frame limit in the main menu and the menus you open from it: the screen's refresh rate instead of
	 * Minecraft's 60, never more than the player's own limit. Loading and connecting stay at 60, so nothing
	 * takes time away from them.
	 */
	public static int menuLimit(Minecraft mc, int minecrafts, int players) {
		if (mc.level != null) forgetMenu();
		if (minecrafts != 60 || players <= 60 || mc.level != null || mc.getOverlay() != null || !mc.isWindowActive()) return minecrafts;
		if (!(mc.screen instanceof net.minecraft.client.gui.screens.TitleScreen) && (mc.screen == null || !mc.screen.shouldCloseOnEsc())) return minecrafts;
		long now = System.nanoTime();
		if (hzAt == 0 || now - hzAt > 1_000_000_000L) { // the window may have moved to another screen
			hzAt = now;
			hz = Math.max(60, mc.getWindow().getRefreshRate());
			reachable(mc.getFps(), Math.min(players, hz));
		}
		return Math.min(players, menuMost > 0 ? Math.min(hz, menuMost) : hz);
	}

	private static int menuMost, missed; // 0 = not limited
	private static int again = 10, held; // seconds until full speed is tried again, and how many have passed

	/**
	 * Once a second in the menus: a graphics card that can't keep up with the screen for three seconds gets a
	 * limit it reaches with a fifth to spare, never below Minecraft's 60, instead of working at 100 % in a menu.
	 * It may only have been busy (the first seconds after the start), so full speed is tried again after 10 seconds,
	 * then after 20, 40 and so on.
	 */
	public static int reachable(int fps, int wanted) {
		int now = menuMost > 0 ? Math.min(wanted, menuMost) : wanted;
		if (menuMost > 0 && ++held >= again) {
			again = Math.min(600, again * 2);
			menuMost = missed = held = 0;
			return wanted;
		}
		if (fps >= now * 0.85f || now <= 60) missed = 0;
		else if (++missed >= 3) {
			missed = held = 0;
			menuMost = now = Math.max(60, Math.min(now, Math.round(fps * 0.08f) * 10));
		}
		return now;
	}

	public static void forgetMenu() { menuMost = missed = held = 0; again = 10; }

	public static boolean highLook(Minecraft mc) {
		var o = mc.options;
		return o.cloudStatus().get() == CloudStatus.OFF && o.particles().get() != ParticleStatus.ALL && !o.entityShadows().get();
	}

	public static void lowestLatency(Minecraft mc) {
		leaveHigh(mc);
		mc.options.framerateLimit().set(UNLIMITED);
		mc.options.enableVsync().set(false);
		mc.options.rawMouseInput().set(true);
		done(mc, "latency");
	}

	public static void highFps(Minecraft mc) {
		var o = mc.options;
		VantaConfig c = VantaConfig.get();
		if (c.savedLook.isEmpty()) c.savedLook = o.cloudStatus().get().name() + "|" + o.particles().get().name() + "|" + o.entityShadows().get();
		o.framerateLimit().set(UNLIMITED);
		o.enableVsync().set(false);
		o.rawMouseInput().set(true);
		o.cloudStatus().set(CloudStatus.OFF);
		o.particles().set(ParticleStatus.DECREASED);
		o.entityShadows().set(false);
		done(mc, "high");
	}

	public static void steady(Minecraft mc) {
		leaveHigh(mc);
		mc.options.framerateLimit().set(steadyCap(mc));
		mc.options.enableVsync().set(false);
		mc.options.rawMouseInput().set(true);
		done(mc, "steady");
	}

	/** Puts back the clouds, particles and shadows High FPS switched off. */
	public static void leaveHigh(Minecraft mc) {
		VantaConfig c = VantaConfig.get();
		if (c.savedLook.isEmpty()) return;
		String[] p = c.savedLook.split("\\|");
		try {
			mc.options.cloudStatus().set(CloudStatus.valueOf(p[0]));
			mc.options.particles().set(ParticleStatus.valueOf(p[1]));
			mc.options.entityShadows().set(Boolean.parseBoolean(p[2]));
		} catch (RuntimeException e) {
			com.vantaclient.VantaClient.LOG.warn("Vanta: could not restore the look from before High FPS ({}): {}", c.savedLook, e.toString());
		}
		c.savedLook = "";
	}

	private static void done(Minecraft mc, String id) {
		VantaConfig c = VantaConfig.get();
		c.perfPreset = id;
		c.save();
		mc.options.save();
	}
}
