package com.vantaclient.compat;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.screen.MainMenu;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.CubemapTextureProvider;
import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureResources;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/** 26.4 version: textures come from providers, and nobody keeps the pixels any more, so this does. */
public final class Tex {
	private Tex() {}

	private record Own(String what, NativeImage pixels, TextureResources texture) {}
	private static final Map<Identifier, Own> OWN = new HashMap<>();
	/** Skins and capes the game downloaded lately; the player preview puts a skin and a cape into one picture. */
	private static final int KEEP = 128;
	private static final LinkedHashMap<Identifier, NativeImage> DOWNLOADED = new LinkedHashMap<>(16, 0.75f, true);

	/** Render thread: shows this picture under this name; the one before is freed. */
	public static void register(Identifier id, String what, NativeImage img) {
		Own old = OWN.get(id);
		show(id, what, img);
		if (old == null) return;
		old.texture.close();
		if (old.pixels != img) old.pixels.close();
	}

	private static void show(Identifier id, String what, NativeImage img) {
		TextureResources t = TextureResources.from2dImage(() -> what, img);
		Minecraft.getInstance().getTextureManager().registerProvider(id, new ExternalTextureProvider(t));
		OWN.put(id, new Own(what, img, t));
	}

	/** Frees a picture that is no longer shown. */
	public static void release(Identifier id) {
		Minecraft.getInstance().getTextureManager().release(id);
		Own old = OWN.remove(id);
		if (old == null) return;
		old.texture.close();
		old.pixels.close();
	}

	public static NativeImage pixels(Identifier id) {
		Own own = OWN.get(id);
		if (own != null) return own.pixels;
		synchronized (DOWNLOADED) { return DOWNLOADED.get(id); }
	}

	public static void upload(Identifier id) {
		Own own = OWN.get(id);
		if (own == null) return;
		show(id, own.what, own.pixels);
		own.texture.close();
	}

	public static void reloadPanorama() {
		var textures = Minecraft.getInstance().getTextureManager();
		textures.registerProvider(MainMenu.PANORAMA, new CubemapTextureProvider());
		textures.getTexture(MainMenu.PANORAMA); // load it now: while the menu is being drawn it is too late, the game ends then
	}

	/** From the game's skin download, before it gives the picture to the graphics card and frees it. */
	public static void downloaded(Identifier id, NativeImage img) {
		NativeImage copy = new NativeImage(img.getWidth(), img.getHeight(), false);
		copy.copyFrom(img);
		synchronized (DOWNLOADED) {
			NativeImage old = DOWNLOADED.put(id, copy);
			if (old != null) old.close();
			if (DOWNLOADED.size() > KEEP) {
				var first = DOWNLOADED.entrySet().iterator();
				first.next().getValue().close();
				first.remove();
			}
		}
	}
}
