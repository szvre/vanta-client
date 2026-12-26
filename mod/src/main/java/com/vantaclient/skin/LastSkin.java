package com.vantaclient.skin;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.util.Heads;
import net.minecraft.client.Minecraft;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Your skin as it was the last time. Minecraft has to ask Mojang for your skin after every start and
 * shows Steve or Alex until the answer is there; the menus show the last known skin in that time.
 */
public final class LastSkin {
	private LastSkin() {}

	private static String url;
	private static boolean slim;
	private static java.util.UUID who; // the account these belong to

	private static Path file() {
		return VantaConfig.dir().resolve("textures").resolve("last-" + Minecraft.getInstance().getUser().getProfileId() + ".txt");
	}

	/** Render thread: {@code now} once Mojang has answered, your last skin until then. */
	public static PlayerSkin orLast(PlayerSkin now) {
		java.util.UUID me = Minecraft.getInstance().getUser().getProfileId();
		if (!me.equals(who)) {
			who = me;
			url = null;
			slim = false;
			try {
				List<String> l = Files.readAllLines(file(), StandardCharsets.UTF_8);
				url = l.get(0);
				slim = l.size() > 1 && "slim".equals(l.get(1));
			} catch (Exception e) {
				url = null; // the first start with this account
			}
		}
		if (now.body() instanceof ClientAsset.DownloadedTexture t) {
			boolean s = now.model() == PlayerModelType.SLIM;
			if (!t.url().equals(url) || s != slim) {
				url = t.url();
				slim = s;
				String text = url + "\n" + (s ? "slim" : "wide") + "\n";
				Path f = file();
				Heads.get(url); // keeps a copy of the picture for the next start
				java.util.concurrent.CompletableFuture.runAsync(() -> {
					try {
						Files.createDirectories(f.getParent());
						Files.writeString(f, text);
					} catch (java.io.IOException e) {
						VantaClient.LOG.warn("Vanta: could not remember your skin: {}", e.toString());
					}
				});
			}
			return now;
		}
		Identifier id = url == null ? null : Heads.get(url);
		return id == null ? now : new PlayerSkin(new ClientAsset.ResourceTexture(id, id), now.cape(), now.elytra(), slim ? PlayerModelType.SLIM : PlayerModelType.WIDE, now.secure());
	}
}
