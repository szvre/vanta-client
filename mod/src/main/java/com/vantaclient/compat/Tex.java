package com.vantaclient.compat;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.mixin.TextureManagerAccessor;
import com.vantaclient.screen.MainMenu;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.CubeMapTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

/** Pictures made by Vanta (heads, skins, screenshots), for the way each Minecraft version keeps textures. */
public final class Tex {
	private Tex() {}

	/** Render thread: shows this picture under this name; the one before is freed. The picture belongs to Minecraft from then on. */
	public static void register(Identifier id, String what, NativeImage img) {
		Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> what, img));
	}

	/** The pixels of a picture that was registered here or downloaded by the game, or null. */
	public static NativeImage pixels(Identifier id) {
		return ((TextureManagerAccessor) Minecraft.getInstance().getTextureManager()).vanta$byPath().get(id) instanceof DynamicTexture d ? d.getPixels() : null;
	}

	/** After its pixels were changed. */
	public static void upload(Identifier id) {
		if (((TextureManagerAccessor) Minecraft.getInstance().getTextureManager()).vanta$byPath().get(id) instanceof DynamicTexture d) d.upload();
	}

	/** Reads the main menu's moving picture again. */
	public static void reloadPanorama() {
		Minecraft.getInstance().getTextureManager().registerAndLoad(MainMenu.PANORAMA, new CubeMapTexture(MainMenu.PANORAMA));
	}
}
