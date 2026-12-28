package com.vantaclient.perf;

import java.lang.reflect.Method;

/** Is Vanta's hook into the terrain drawing really in place? Asked before NVIDIA's second core is switched on. */
final class DrawHook {
	private DrawHook() {}

	/** If a Sodium update renames that call, the hook into it is silently skipped. */
	static boolean inPlace() throws ClassNotFoundException {
		boolean call = false, hook = false;
		for (Method m : Class.forName("net.caffeinemc.mods.sodium.client.gl.device.GLRenderDevice$ImmediateDrawCommandList").getDeclaredMethods()) {
			if (m.getName().equals("multiDrawElementsBaseVertex") && m.getParameterCount() == 2) call = true;
			if (m.getName().contains("vanta$indirect")) hook = true;
		}
		return call && hook;
	}
}
