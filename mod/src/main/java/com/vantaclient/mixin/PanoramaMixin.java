package com.vantaclient.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.screen.MainMenu;
import net.minecraft.client.renderer.texture.CubeMapTexture;
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The moving picture behind the main menu loses its colours with the Black and white design. */
@Mixin(CubeMapTexture.class)
public abstract class PanoramaMixin extends ReloadableTexture {
	protected PanoramaMixin(Identifier id) {
		super(id);
	}

	@Inject(method = "loadContents", at = @At("RETURN"))
	private void vanta$grey(ResourceManager resources, CallbackInfoReturnable<TextureContents> cir) {
		if (!MainMenu.PANORAMA.equals(resourceId())) return;
		boolean grey = MainMenu.greyPanorama();
		MainMenu.panoramaIsGrey = grey;
		if (!grey) return;
		NativeImage img = cir.getReturnValue().image();
		long sum = 0;
		for (int y = 0; y < img.getHeight(); y++) for (int x = 0; x < img.getWidth(); x++) sum += vanta$light(img.getPixel(x, y));
		// a night picture is lifted, so every Minecraft version ends up about as bright
		double mean = Math.max(0.02, sum / 255.0 / Math.max(1L, (long) img.getWidth() * img.getHeight()));
		double gamma = Math.clamp(Math.log(0.42) / Math.log(Math.min(0.98, mean)), 0.45, 1.0);
		int[] lift = new int[256];
		for (int i = 0; i < 256; i++) lift[i] = (int) Math.round(255 * Math.pow(i / 255.0, gamma));
		for (int y = 0; y < img.getHeight(); y++) for (int x = 0; x < img.getWidth(); x++) {
			int c = img.getPixel(x, y), v = lift[vanta$light(c)];
			img.setPixel(x, y, c & 0xFF000000 | v << 16 | v << 8 | v);
		}
	}

	@Unique
	private static int vanta$light(int c) {
		return (299 * (c >> 16 & 255) + 587 * (c >> 8 & 255) + 114 * (c & 255)) / 1000;
	}
}
