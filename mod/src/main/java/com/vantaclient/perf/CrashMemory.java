package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Remembers in a small file in the config folder how the last game with one of the graphics boosts ended.
 * After a graphics driver crash it stays off in that instance, see {@link CrashGuard}.
 */
final class CrashMemory {
	/** NVIDIA, AMD and Intel; NVIDIA uses the same file for OpenGL and Vulkan. */
	private static final String[] DRIVERS = {"nvoglv64", "atio6axx", "amdvlk64", "ig75icd64", "ig7icd64", "ig8icd64", "ig9icd64", "ig11icd64", "ig12icd64", "igvk64", "igxelpgicd64", "vulkan-1.dll"};

	private final Path file;
	private final String what;

	CrashMemory(String file, String what) {
		this.file = FabricLoader.getInstance().getConfigDir().resolve(file);
		this.what = what;
	}

	/** Call once per game, before it is used. False = leave it off this time. */
	boolean start() throws IOException {
		String last = Files.exists(file) ? Files.readString(file) : "ended";
		CrashGuard.Next next = CrashGuard.next(last, driverCrash(CrashGuard.since(last)), System.currentTimeMillis());
		Files.createDirectories(file.getParent());
		Files.writeString(file, next.line());
		if (!next.use()) VantaClient.LOG.warn("Vanta Boost: {} is off ({})", what, next.line());
		return next.use();
	}

	void ended() {
		try {
			Files.writeString(file, "ended");
		} catch (IOException ignored) {
			// counts as one end without a goodbye
		}
	}

	private static boolean driverCrash(long since) throws IOException {
		Path game = FabricLoader.getInstance().getGameDir();
		return newer(game, "hs_err_pid*.log", since, DRIVERS) || newer(game.resolve("crash-reports"), "*.txt", since, "renderpearl.backend.vulkan", "blaze3d.vulkan");
	}

	private static boolean newer(Path folder, String name, long since, String... words) throws IOException {
		if (!Files.isDirectory(folder)) return false;
		try (DirectoryStream<Path> reports = Files.newDirectoryStream(folder, name)) {
			for (Path p : reports) {
				if (Files.getLastModifiedTime(p).toMillis() < since) continue;
				String text = new String(Files.readAllBytes(p), StandardCharsets.ISO_8859_1);
				for (String w : words) if (text.contains(w)) return true;
			}
		}
		return false;
	}
}
