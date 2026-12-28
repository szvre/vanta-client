package com.vantaclient.perf;

/**
 * Minecraft 26.2 to 26.4 with OpenGL: NVIDIA's second driver core stays off, as Sodium wants it.
 * It was built and measured here too (28 December 2026, 80 mobs, RTX 4060): 951 FPS without it and 983 with it on 26.3,
 * 450 and 455 with 118 mods. On 26.1 and older it gives about 70 % more, on 26.2 and newer Vulkan does ({@link VulkanChoice}).
 */
final class DrawHook {
	private DrawHook() {}

	static boolean inPlace() { return false; }
}
