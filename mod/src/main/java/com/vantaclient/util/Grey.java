package com.vantaclient.util;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.screen.MainMenu;

/** Takes the colours out of the main menu's moving picture while the Black and white design is on. */
public final class Grey {
	private Grey() {}

	public static void panorama(NativeImage img) {
		boolean grey = MainMenu.greyPanorama();
		MainMenu.panoramaIsGrey = grey;
		if (!grey) return;
		long sum = 0;
		for (int y = 0; y < img.getHeight(); y++) for (int x = 0; x < img.getWidth(); x++) sum += light(img.getPixel(x, y));
		// a night picture is lifted, so every Minecraft version ends up about as bright
		double mean = Math.max(0.02, sum / 255.0 / Math.max(1L, (long) img.getWidth() * img.getHeight()));
		double gamma = Math.max(0.45, Math.min(1.0, Math.log(0.42) / Math.log(Math.min(0.98, mean))));
		int[] lift = new int[256];
		for (int i = 0; i < 256; i++) lift[i] = (int) Math.round(255 * Math.pow(i / 255.0, gamma));
		for (int y = 0; y < img.getHeight(); y++) for (int x = 0; x < img.getWidth(); x++) {
			int c = img.getPixel(x, y), v = lift[light(c)];
			img.setPixel(x, y, c & 0xFF000000 | v << 16 | v << 8 | v);
		}
	}

	private static int light(int c) {
		return (299 * (c >> 16 & 255) + 587 * (c >> 8 & 255) + 114 * (c & 255)) / 1000;
	}
}
