package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;
import org.lwjgl.opengl.GL;
import org.lwjgl.opengl.GLCapabilities;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Vanta Boost, driver part (NVIDIA on Windows with Sodium, Minecraft 1.21.x).
 *
 * <p>NVIDIA's driver can do its own work on a second CPU core, which frees the game's main thread.
 * Sodium switches that off, because its terrain draws read their lists from the game's memory and
 * that goes badly with the second core. {@link IndirectDraws} puts those lists into a GPU buffer,
 * so the reason is gone. The driver only listens to this while the window is being created:
 * switching it later does nothing.
 *
 * <p>Safety: if Java itself crashed while this was on, it stays off in that instance from then on
 * (config/vanta-driver-boost.txt, delete the file to try again). -Dvanta.driver.off=true also
 * switches it off.
 *
 * <p>Not with Voxy: it asks the driver questions several times per frame, and each answer has to
 * wait for the second core. Measured in a 119-mod PvP pack (8 runs, 22 December 2026): the same
 * average FPS, but 1 % lows of 135-160 without this and 89-132 with it.
 */
public final class DriverBoost {
	private DriverBoost() {}

	private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("vanta-driver-boost.txt");
	private static boolean on, started;

	/** Called by Sodium's own switch-off while the window is created. True = leave the driver alone. */
	public static boolean takeOver() {
		try {
			if (Boolean.getBoolean("vanta.driver.off") || FabricLoader.getInstance().isModLoaded("voxy")) return false;
			String version = FabricLoader.getInstance().getModContainer("minecraft").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");
			if (!version.startsWith("1.21")) return false; // 26.x: Sodium has a new renderer
			GLCapabilities caps = GL.getCapabilities();
			if (!(caps.OpenGL44 || caps.GL_ARB_buffer_storage) || !(caps.OpenGL43 || caps.GL_ARB_multi_draw_indirect)) return false;
			if (crashedBefore()) return false;
			if (!IndirectDraws.ready()) return false;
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

	/** The file holds when a game with this on was started; a newer Java crash report means it may be to blame. */
	private static boolean crashedBefore() throws IOException {
		if (Files.exists(FILE)) {
			String text = Files.readString(FILE).trim();
			if (text.startsWith("off")) return true;
			long since = text.matches("\\d+") ? Long.parseLong(text) : Long.MAX_VALUE;
			try (DirectoryStream<Path> reports = Files.newDirectoryStream(FabricLoader.getInstance().getGameDir(), "hs_err_pid*.log")) {
				for (Path p : reports) {
					if (Files.getLastModifiedTime(p).toMillis() < since || !Files.readString(p).contains("nvoglv64")) continue;
					Files.writeString(FILE, "off - the graphics driver crashed (" + p.getFileName() + "). Delete this file to try again.");
					VantaClient.LOG.warn("Vanta Boost: the driver part is off from now on, the graphics driver crashed last time ({})", p.getFileName());
					return true;
				}
			}
		}
		Files.createDirectories(FILE.getParent());
		Files.writeString(FILE, Long.toString(System.currentTimeMillis()));
		return false;
	}
}
