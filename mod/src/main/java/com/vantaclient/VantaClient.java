package com.vantaclient;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.config.VantaConfig;
import net.fabricmc.api.ClientModInitializer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

public final class VantaClient implements ClientModInitializer {
	public static final Logger LOG = LoggerFactory.getLogger("Vanta");
	public static final String LAUNCHER_VERSION = System.getProperty("vanta.launcher");

	@Override
	public void onInitializeClient() {
		com.vantaclient.hud.Hud.captureDefaults();
		VantaConfig.get().load();
		com.vantaclient.online.LauncherLink.start();
		LOG.info("Vanta Client in-game client loaded (launcher {}). Press Right Shift in game.", LAUNCHER_VERSION == null ? "not detected" : LAUNCHER_VERSION);
	}

	// ---------------- local-only cape ----------------
	private static final Identifier CAPE_ID = Identifier.fromNamespaceAndPath("vanta", "local_cape");
	private static ClientAsset.Texture capeTexture;
	private static boolean capeTried;

	/**
	 * The cape image the launcher put in config/vanta/local-cape.png, as a texture only this
	 * client draws (on your own player). Other players never see it.
	 */
	public static ClientAsset.Texture localCape() {
		if (true) return null; // custom uploaded capes were removed; official capes only
		if (!capeTried) {
			capeTried = true;
			Path f = VantaConfig.dir().resolve("local-cape.png");
			if (Files.isRegularFile(f)) {
				try (InputStream in = Files.newInputStream(f)) {
					NativeImage img = NativeImage.read(in);
					Minecraft.getInstance().getTextureManager().register(CAPE_ID, new DynamicTexture(() -> "vanta local cape", img));
					capeTexture = new ClientAsset.ResourceTexture(CAPE_ID, CAPE_ID);
				} catch (Exception e) {
					LOG.warn("Vanta: could not load the local cape: {}", e.toString());
				}
			}
		}
		return capeTexture;
	}

	public static void reloadCape() {
		capeTried = false;
		capeTexture = null;
	}
}
