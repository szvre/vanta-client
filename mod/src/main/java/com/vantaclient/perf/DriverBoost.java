package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;
import org.lwjgl.opengl.GL;
import org.lwjgl.opengl.GL11C;
import org.lwjgl.opengl.GLCapabilities;

import java.io.IOException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Vanta Boost, driver part (NVIDIA on Windows with Sodium, Minecraft 1.21.x).
 *
 * <p>NVIDIA's driver can do its own work on a second CPU core, which frees the game's main thread.
 * Sodium switches that off, because its terrain draws read their lists from the game's memory and
 * that goes badly with the second core. {@link IndirectDraws} puts those lists into a GPU buffer,
 * so the reason is gone. The driver only listens to this while the window is being created:
 * switching it later does nothing.
 *
 * <p>Safety: only with a driver from mid-2024 or newer and with Vanta's own terrain draws in place.
 * After a graphics driver crash it stays off in that instance; after two games in a row that just
 * stopped, one runs without it ({@link CrashGuard}, config/vanta-driver-boost.txt). -Dvanta.driver.off=true also switches it off.
 *
 * <p>Voxy asks the driver about 15 questions per frame, and each answer has to wait for the second
 * core. {@link DriverAnswers} remembers those, otherwise the 1 % lows get worse instead of better.
 */
public final class DriverBoost {
	private DriverBoost() {}

	private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("vanta-driver-boost.txt");
	/**
	 * Measured on 22 December 2026 (server with 80 mobs, 1280x720): with Distant Horizons the second core
	 * runs without trouble but brings nothing, because the mod asks the driver too much; VulkanMod doesn't
	 * use OpenGL. Nvidium gains about half and is fine with it.
	 */
	private static final String[] OTHER_RENDERERS = {"distanthorizons", "vulkanmod"};
	/** Drivers 526.47 to 536.23 are known to crash with Sodium; anything older than mid-2024 stays on the safe side. */
	private static final double OLDEST_DRIVER = 560;
	private static boolean on, started;

	/** Called by Sodium's own switch-off while the window is created. True = leave the driver alone. */
	public static boolean takeOver() {
		try {
			if (Boolean.getBoolean("vanta.driver.off")) return false;
			if (Boolean.getBoolean("vanta.driver.novoxy") && FabricLoader.getInstance().isModLoaded("voxy")) return false;
			for (String other : OTHER_RENDERERS) if (!other.equals(System.getProperty("vanta.driver.try")) && FabricLoader.getInstance().isModLoaded(other)) return false;
			String version = FabricLoader.getInstance().getModContainer("minecraft").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");
			if (!version.startsWith("1.21")) return false; // 26.x: Sodium has a new renderer
			GLCapabilities caps = GL.getCapabilities();
			if (!(caps.OpenGL44 || caps.GL_ARB_buffer_storage) || !(caps.OpenGL43 || caps.GL_ARB_multi_draw_indirect)) return false;
			if (driver(GL11C.glGetString(GL11C.GL_VERSION)) < OLDEST_DRIVER || !hooked()) return false;
			if (!IndirectDraws.ready() || crashedBefore()) return false;
			IndirectDraws.enabled = true;
			on = true;
			return true;
		} catch (Throwable t) {
			VantaClient.LOG.warn("Vanta Boost: the driver part stays off: {}", t.toString());
			return false;
		}
	}

	/** Render thread, every frame; only the first call does anything. */
	public static void tick() {
		if (started) return;
		started = true;
		Boost.renderThread();
		VantaClient.LOG.info("Vanta Boost: NVIDIA's second driver core {}", on ? "on, terrain draws through a GPU buffer" : "not used here");
	}

	/** The game is closing in the normal way: whatever happens from here on, the driver part ran well. */
	public static void ended() {
		if (!on) return;
		try {
			Files.writeString(FILE, "ended");
		} catch (IOException ignored) {
			// counts as one end without a goodbye
		}
	}

	/** See {@link CrashGuard}: off for good after a driver crash, off for one game after two ends in a row nobody can explain. */
	private static boolean crashedBefore() throws IOException {
		String last = Files.exists(FILE) ? Files.readString(FILE) : "ended";
		CrashGuard.Next next = CrashGuard.next(last, driverCrash(CrashGuard.since(last)), System.currentTimeMillis());
		Files.createDirectories(FILE.getParent());
		Files.writeString(FILE, next.line());
		if (!next.use()) VantaClient.LOG.warn("Vanta Boost: the driver part is off ({})", next.line());
		return !next.use();
	}

	private static boolean driverCrash(long since) throws IOException {
		try (DirectoryStream<Path> reports = Files.newDirectoryStream(FabricLoader.getInstance().getGameDir(), "hs_err_pid*.log")) {
			for (Path p : reports) if (Files.getLastModifiedTime(p).toMillis() >= since && new String(Files.readAllBytes(p), StandardCharsets.ISO_8859_1).contains("nvoglv64")) return true;
		}
		return false;
	}

	/**
	 * The second core is only safe while Sodium's terrain really goes through {@link IndirectDraws}. If a
	 * Sodium update renames that call, Vanta's hook into it is silently skipped, so look before switching on.
	 */
	private static boolean hooked() throws ClassNotFoundException {
		boolean call = false, hook = false;
		for (Method m : Class.forName("net.caffeinemc.mods.sodium.client.gl.device.GLRenderDevice$ImmediateDrawCommandList").getDeclaredMethods()) {
			if (m.getName().equals("multiDrawElementsBaseVertex") && m.getParameterCount() == 2) call = true;
			if (m.getName().contains("vanta$indirect")) hook = true;
		}
		return call && hook;
	}

	/** NVIDIA's version out of "4.6.0 NVIDIA 610.88"; 0 = another maker's driver. */
	static double driver(String glVersion) {
		Matcher m = Pattern.compile("NVIDIA (\\d+\\.\\d+)").matcher(glVersion == null ? "" : glVersion);
		return m.find() ? Double.parseDouble(m.group(1)) : 0;
	}
}
