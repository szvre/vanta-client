package com.vantaclient.util;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.io.InputStream;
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
	private static final Map<String, Boolean> PENDING = new ConcurrentHashMap<>();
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
		if (PENDING.putIfAbsent(url, true) != null) return null;
		HTTP.sendAsync(HttpRequest.newBuilder(URI.create(u)).timeout(Duration.ofSeconds(10)).build(), HttpResponse.BodyHandlers.ofInputStream())
				.thenAccept(r -> {
					if (r.statusCode() != 200) return;
					try (InputStream in = r.body()) {
						NativeImage img = NativeImage.read(in);
						Minecraft.getInstance().execute(() -> {
							Identifier tex = Identifier.fromNamespaceAndPath("vanta", "head/" + Integer.toHexString(url.hashCode()).toLowerCase(Locale.ROOT));
							Minecraft.getInstance().getTextureManager().register(tex, new DynamicTexture(() -> "vanta head", img));
							LOADED.put(url, tex);
						});
					} catch (Exception ignored) {
					}
				});
		return null;
	}
}
