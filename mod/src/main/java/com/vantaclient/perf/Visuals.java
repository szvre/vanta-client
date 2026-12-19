package com.vantaclient.perf;

import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;

/**
 * Undoes the look-changing settings of the old "Extreme FPS" setup (no mipmaps, entities at
 * 75% distance, opaque leaves, no smooth lighting). The setups no longer change how it looks.
 */
public final class Visuals {
	private Visuals() {}
	private static boolean checked;

	/** True when one of the old Extreme setup's visual changes is still in place. */
	public static boolean changed(Minecraft mc) {
		var o = mc.options;
		return !o.ambientOcclusion().get() || o.mipmapLevels().get() == 0 || o.entityDistanceScaling().get() < 1.0 || !o.cutoutLeaves().get();
	}

	public static void restore(Minecraft mc) {
		var o = mc.options;
		boolean rebuild = !o.ambientOcclusion().get() || !o.cutoutLeaves().get();
		o.ambientOcclusion().set(true);
		o.cutoutLeaves().set(true);
		if (o.mipmapLevels().get() == 0) o.mipmapLevels().set(4);
		if (o.entityDistanceScaling().get() < 1.0) o.entityDistanceScaling().set(1.0);
		o.save();
		if (rebuild && mc.levelRenderer != null) mc.levelRenderer.allChanged();
	}

	/**
	 * Once per start: Lowest latency is the default mode, the old Extreme setup's look is undone
	 * and the old Max FPS setup becomes High FPS.
	 */
	public static void tick(Minecraft mc) {
		if (checked || mc.options == null || mc.getWindow() == null) return;
		checked = true;
		VantaConfig c = VantaConfig.get();
		// the launcher's performance mode picks the in-game mode at every launch
		String fromLauncher = System.getProperty("vanta.perfMode", "");
		if ("both".equals(c.perfPreset) && changed(mc)) restore(mc);
		if ("high".equals(fromLauncher)) { Modes.highFps(mc); return; }
		if ("latency".equals(fromLauncher)) { Modes.lowestLatency(mc); return; }
		switch (c.perfPreset) {
			case "" -> Modes.highFps(mc);
			case "both" -> {
				if (changed(mc)) restore(mc);
				Modes.lowestLatency(mc);
				com.vantaclient.VantaClient.LOG.info("Vanta: undid the old Extreme FPS setup's visual changes");
			}
			case "max" -> {
				if (c.savedLook.isEmpty()) c.savedLook = "FANCY|ALL|true"; // what it was before is unknown: Minecraft's defaults
				c.perfPreset = "high";
				c.save();
			}
			default -> { }
		}
	}
}
