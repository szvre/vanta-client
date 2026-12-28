package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;
import org.lwjgl.opengl.GL;
import org.lwjgl.opengl.GL11C;
import org.lwjgl.opengl.GLCapabilities;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Vanta Boost, driver part (NVIDIA on Windows with Sodium, Minecraft 1.21.x and 26.x with OpenGL).
 *
 * <p>NVIDIA's driver can do its own work on a second CPU core, which frees the game's main thread.
 * Sodium switches that off, because its terrain draws read their lists from the game's memory and
 * that goes badly with the second core. {@link IndirectDraws} puts those lists into a GPU buffer,
 * so the reason is gone. The driver only listens to this while the window is being created:
 * switching it later does nothing.
 *
 * <p>Safety: only with a driver from mid-2024 or newer and with Vanta's own terrain draws in place ({@link DrawHook}).
 * After a graphics driver crash it stays off in that instance; after two games in a row that just
 * stopped, one runs without it ({@link CrashGuard}, config/vanta-driver-boost.txt). -Dvanta.driver.off=true also switches it off.
 *
 * <p>Voxy asks the driver about 15 questions per frame, and each answer has to wait for the second
 * core. {@link DriverAnswers} remembers those, otherwise the 1 % lows get worse instead of better.
 */
public final class DriverBoost {
	private DriverBoost() {}

	private static final CrashMemory MEMORY = new CrashMemory("vanta-driver-boost.txt", "the driver part");
	/**
	 * Measured on 22 December 2026 (server with 80 mobs, 1280x720): with Distant Horizons the second core
	 * runs without trouble but brings nothing, because the mod asks the driver too much; VulkanMod doesn't
	 * use OpenGL. Nvidium gains about half and is fine with it.
	 */
	private static final String[] OTHER_RENDERERS = {"distanthorizons", "vulkanmod"};
	/** Drivers 526.47 to 536.23 are known to crash with Sodium; anything older than mid-2024 stays on the safe side. */
	private static final double OLDEST_DRIVER = 560;
	private static boolean on, started, told;
	private static int frames;

	private static Boolean decided;

	/** Called by Sodium's own switch-off once the window is there. True = leave the driver alone. */
	public static boolean takeOver() {
		if (decided == null) decided = decide();
		return decided;
	}

	/** Needs the OpenGL context. The answer stays the same for the whole game. */
	private static boolean decide() {
		try {
			if (Boolean.getBoolean("vanta.driver.off")) return false;
			if (Boolean.getBoolean("vanta.driver.novoxy") && FabricLoader.getInstance().isModLoaded("voxy")) return false;
			for (String other : OTHER_RENDERERS) if (!other.equals(System.getProperty("vanta.driver.try")) && FabricLoader.getInstance().isModLoaded(other)) return false;
			GLCapabilities caps = GL.getCapabilities();
			if (!(caps.OpenGL44 || caps.GL_ARB_buffer_storage) || !(caps.OpenGL43 || caps.GL_ARB_multi_draw_indirect)) return false;
			if (driver(GL11C.glGetString(GL11C.GL_VERSION)) < OLDEST_DRIVER || !DrawHook.inPlace()) return false;
			if (!IndirectDraws.ready() || !MEMORY.start()) return false;
			IndirectDraws.enabled = true;
			on = true;
			return true;
		} catch (Throwable t) {
			VantaClient.LOG.warn("Vanta Boost: the driver part stays off: {}", t.toString());
			return false;
		}
	}

	/** Render thread, every frame; only the first ones do anything. */
	public static void tick() {
		if (told) return;
		if (!started) {
			started = true;
			Boost.renderThread();
		}
		if (decided == null && ++frames < 200) return; // Sodium asks before the first picture on 1.21.x, after it on 26.x
		told = true;
		VantaClient.LOG.info("Vanta Boost: NVIDIA's second driver core {}", on ? "on, terrain draws through a GPU buffer" : "not used here");
	}

	/** The game is closing in the normal way: whatever happens from here on, the driver part ran well. */
	public static void ended() {
		if (on) MEMORY.ended();
	}

	/** NVIDIA's version out of "4.6.0 NVIDIA 610.88"; 0 = another maker's driver. */
	static double driver(String glVersion) {
		Matcher m = Pattern.compile("NVIDIA (\\d+\\.\\d+)").matcher(glVersion == null ? "" : glVersion);
		return m.find() ? Double.parseDouble(m.group(1)) : 0;
	}
}
