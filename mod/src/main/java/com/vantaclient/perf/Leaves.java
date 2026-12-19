package com.vantaclient.perf;

import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;

/**
 * Leaf culling for the FPS setups: faces where two leaf blocks touch are not drawn.
 * With More Culling installed this uses its "Depth" leaf culling (keeps see-through leaves,
 * drops the hidden inner faces). Without it, it falls back to Minecraft's opaque leaves,
 * which also skip every face between two leaf blocks.
 */
public final class Leaves {
	private Leaves() {}

	public static boolean moreCulling() {
		return FabricLoader.getInstance().isModLoaded("moreculling");
	}

	/** True when the inner leaf faces are already being skipped. */
	public static boolean culled(Minecraft mc) {
		if (moreCulling()) {
			Object cfg = config();
			Object mode = cfg == null ? null : get(cfg, "leavesCullingMode");
			return mode != null && !"DEFAULT".equals(((Enum<?>) mode).name());
		}
		return !mc.options.cutoutLeaves().get();
	}

	/** Turns leaf culling on and rebuilds the visible chunks once so it shows straight away. */
	public static void cull(Minecraft mc) {
		boolean changed = false;
		if (moreCulling()) {
			try {
				Object cfg = config();
				Object mode = get(cfg, "leavesCullingMode");
				if (mode == null || "DEFAULT".equals(((Enum<?>) mode).name())) {
					Class<?> en = Class.forName("ca.fxco.moreculling.config.option.LeavesCullingMode");
					var f = cfg.getClass().getField("leavesCullingMode");
					f.set(cfg, en.getMethod("valueOf", String.class).invoke(null, "DEPTH"));
					holder().getClass().getMethod("save").invoke(holder());
					changed = true;
				}
			} catch (Throwable t) {
				com.vantaclient.VantaClient.LOG.warn("Vanta: could not switch on More Culling leaf culling: {}", t.toString());
			}
		} else if (mc.options.cutoutLeaves().get()) {
			mc.options.cutoutLeaves().set(false);
			changed = true;
		}
		if (changed && mc.levelRenderer != null) mc.levelRenderer.allChanged();
	}

	private static Object holder() throws Exception {
		Class<?> auto = Class.forName("me.shedaniel.autoconfig.AutoConfig");
		Class<?> cfgClass = Class.forName("ca.fxco.moreculling.config.MoreCullingConfig");
		return auto.getMethod("getConfigHolder", Class.class).invoke(null, cfgClass);
	}

	private static Object config() {
		try {
			Object h = holder();
			return h.getClass().getMethod("getConfig").invoke(h);
		} catch (Throwable t) {
			return null;
		}
	}

	private static Object get(Object o, String field) {
		try {
			return o.getClass().getField(field).get(o);
		} catch (Throwable t) {
			return null;
		}
	}
}
