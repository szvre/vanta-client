package com.vantaclient.util;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import com.vantaclient.config.VantaConfig;

import java.nio.file.Files;
import java.nio.file.Path;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Player heads for any Minecraft skin URL (friends, other accounts), loaded once in the background. */
public final class Heads {
	private Heads() {}

	private static final Map<String, Identifier> LOADED = new ConcurrentHashMap<>();
	private static final Map<String, Long> PENDING = new ConcurrentHashMap<>();
	private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

	/** Draws the head (with hat layer), or a neutral tile while it loads. */
	public static void draw(GuiGraphics g, String skinUrl, int x, int y, int size) {
		Identifier id = skinUrl == null ? null : get(skinUrl);
		if (id == null) {
			Ui.round(g, x, y, size, size, Math.max(2, size / 6), 0xFF2A2A33);
			return;
		}
		g.blit(RenderPipelines.GUI_TEXTURED, id, x, y, 8f, 8f, size, size, 8, 8, 64, 64);
		g.blit(RenderPipelines.GUI_TEXTURED, id, x, y, 40f, 8f, size, size, 8, 8, 64, 64);
	}

	/** The whole texture for a Minecraft texture URL (skins, capes), or null while it loads. */
	public static Identifier get(String url) {
		Identifier id = LOADED.get(url);
		if (id != null) return id;
		String u = url.replace("http://", "https://");
		if (!u.startsWith("https://textures.minecraft.net/texture/")) return null;
		// a picture that didn't arrive (no internet for a moment) is asked for again after half a minute
		Long asked = PENDING.get(url);
		long now = System.currentTimeMillis();
		if (asked != null && now - asked < 30_000) return null;
		PENDING.put(url, now);
		String hash = u.substring("https://textures.minecraft.net/texture/".length());
		Path file = hash.matches("[0-9a-f]{20,80}") ? VantaConfig.dir().resolve("textures").resolve(hash + ".png") : null;
		// the address is the picture's own checksum: a saved copy never goes out of date
		java.util.concurrent.CompletableFuture.runAsync(() -> {
			if (file != null && Files.isRegularFile(file)) {
				try {
					show(url, NativeImage.read(new java.io.ByteArrayInputStream(Files.readAllBytes(file))));
					return;
				} catch (Exception e) {
					// a damaged copy: downloaded again
				}
			}
			download(url, u, file);
		});
		return null;
	}

	private static void show(String url, NativeImage img) {
		Minecraft.getInstance().execute(() -> {
			Identifier tex = Identifier.fromNamespaceAndPath("vanta", "head/" + Integer.toHexString(url.hashCode()).toLowerCase(Locale.ROOT));
			Minecraft.getInstance().getTextureManager().register(tex, new DynamicTexture(() -> "vanta head", img));
			LOADED.put(url, tex);
		});
	}

	private static void download(String url, String u, Path file) {
		HTTP.sendAsync(HttpRequest.newBuilder(URI.create(u)).timeout(Duration.ofSeconds(10)).build(), HttpResponse.BodyHandlers.ofByteArray())
				.thenAccept(r -> {
					if (r.statusCode() != 200) return;
					try {
						show(url, NativeImage.read(new java.io.ByteArrayInputStream(r.body())));
						if (file == null) return;
						Files.createDirectories(file.getParent());
						Path part = file.resolveSibling(file.getFileName() + "." + Thread.currentThread().threadId() + ".tmp");
						Files.write(part, r.body());
						Files.move(part, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
					} catch (Exception ignored) {
						// no picture this time, or only the saved copy is missing
					}
				});
	}
}
