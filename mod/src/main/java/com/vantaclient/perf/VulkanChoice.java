package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.SemanticVersion;
import net.fabricmc.loader.api.Version;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * Minecraft can draw with Vulkan from 26.2 on, which takes much less work per frame than OpenGL
 * (28 December 2026, server with 80 mobs, RTX 4060: 1480 instead of 950 FPS). From 26.4 on it does so by itself.
 * On 26.2 and 26.3 Vanta puts Vulkan first when the player left the setting on "Default" and no mod
 * talks to OpenGL directly. If Vulkan can't start, Minecraft takes OpenGL as before; after a graphics
 * crash it stays with OpenGL ({@link CrashMemory}). -Dvanta.vulkan.off=true switches this off.
 */
public final class VulkanChoice {
	private VulkanChoice() {}

	/** These have OpenGL code and also work with Vulkan (tried out), from the version given. */
	private static final Map<String, String> FINE = Map.of("sodium", "0.9", "iris", "1.12.3", "immediatelyfast", "1.16.6", "vanta", "0",
			"sodium-extra", "0.9.7", "xaerominimap", "26.6.3", "xaeroworldmap", "1.47.3", "xaerolib", "1.8.11");
	private static final CrashMemory MEMORY = new CrashMemory("vanta-vulkan.txt", "Vulkan");
	private static boolean asked, first;

	/** @param backends what Minecraft tries, in this order */
	public static void order(Object[] backends) {
		if (backends == null || backends.length != 2 || !backends[1].getClass().getSimpleName().equals("VulkanBackend")) return;
		if (!asked) {
			asked = true;
			first = choose();
		}
		if (!first) return;
		Object opengl = backends[0];
		backends[0] = backends[1];
		backends[1] = opengl;
	}

	private static boolean choose() {
		if (Boolean.getBoolean("vanta.vulkan.off")) return false;
		try {
			long start = System.nanoTime();
			List<String> needOpenGl = FabricLoader.getInstance().getAllMods().parallelStream().filter(VulkanChoice::needsOpenGl).map(m -> m.getMetadata().getName()).sorted().toList();
			if (needOpenGl.isEmpty() && shadersOn()) needOpenGl = List.of("the shader pack");
			long ms = (System.nanoTime() - start) / 1_000_000;
			if (!needOpenGl.isEmpty()) {
				VantaClient.LOG.info("Vanta Boost: staying with OpenGL because of {} (looked in {} ms)", String.join(", ", needOpenGl), ms);
				return false;
			}
			if (!MEMORY.start()) return false;
			VantaClient.LOG.info("Vanta Boost: Vulkan first, no mod needs OpenGL (looked in {} ms)", ms);
			return true;
		} catch (Throwable t) {
			VantaClient.LOG.warn("Vanta Boost: staying with OpenGL: {}", t.toString());
			return false;
		}
	}

	/** Shader packs are written for OpenGL; Iris on Vulkan is new, so a player who uses one stays where it surely works. */
	private static boolean shadersOn() throws IOException {
		Path file = FabricLoader.getInstance().getConfigDir().resolve("iris.properties");
		if (!FabricLoader.getInstance().isModLoaded("iris") || !Files.exists(file)) return false;
		List<String> lines = Files.readAllLines(file, StandardCharsets.ISO_8859_1);
		return lines.contains("enableShaders=true") && lines.stream().anyMatch(l -> l.startsWith("shaderPack=") && l.length() > 11);
	}

	private static boolean needsOpenGl(ModContainer mod) {
		String id = mod.getMetadata().getId();
		if (id.equals("minecraft") || id.equals("java") || id.equals("fabricloader") || id.startsWith("fabric-")) return false;
		String from = FINE.get(id);
		if (from != null) {
			try {
				Version v = mod.getMetadata().getVersion();
				if (!(v instanceof SemanticVersion) || v.compareTo(Version.parse(from)) >= 0) return false;
			} catch (Exception e) {
				return true;
			}
			return true;
		}
		for (Path root : mod.getRootPaths()) {
			try (Stream<Path> files = Files.walk(root)) {
				if (files.filter(p -> p.toString().endsWith(".class")).anyMatch(VulkanChoice::usesOpenGl)) return true;
			} catch (IOException e) {
				return true;
			}
		}
		return false;
	}

	private static boolean usesOpenGl(Path file) {
		try {
			return new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1).contains("org/lwjgl/opengl/");
		} catch (IOException e) {
			return true;
		}
	}

	/** The game closes in the normal way. */
	public static void ended() {
		if (first) MEMORY.ended();
	}
}
