package com.vantaclient.util;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.resolver.ServerAddress;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * The server you last got into, for the main menu's Rejoin button. Minecraft's own "last server" only
 * changes with Direct Connect, so it kept an old address however often you joined from your list.
 */
public final class LastServer {
	private LastServer() {}

	private static Path file() { return VantaConfig.dir().resolve("last-server.json"); }

	/** Called once the server has let you in (a failed try does not count as played). */
	public static void joined(ServerData d) {
		if (d == null || d.isRealm() || d.isLan() || d.ip == null || d.ip.isBlank()) return;
		if (d.ip.startsWith("127.0.0.1:")) return; // joined through a Vanta code: that address ends with the connection
		JsonObject o = new JsonObject();
		o.addProperty("name", d.name);
		o.addProperty("ip", d.ip);
		try {
			Files.createDirectories(file().getParent());
			Files.writeString(file(), o.toString(), StandardCharsets.UTF_8);
		} catch (IOException e) {
			VantaClient.LOG.warn("Vanta: could not remember the last server: {}", e.toString());
		}
	}

	/** Null when there is none yet. Its entry in your server list wins, so a new name shows. */
	public static ServerData get(Minecraft mc) {
		String ip = null, name = null;
		try {
			if (Files.exists(file())) {
				JsonObject o = JsonParser.parseString(Files.readString(file(), StandardCharsets.UTF_8)).getAsJsonObject();
				ip = o.get("ip").getAsString();
				name = o.has("name") ? o.get("name").getAsString() : null;
			}
		} catch (IOException | RuntimeException e) {
			VantaClient.LOG.warn("Vanta: could not read the last server: {}", e.toString());
			ip = null;
		}
		if (ip == null || ip.isBlank()) { // nothing joined with this version yet: Minecraft's own, but not an old test on this PC
			ip = mc.options.lastMpIp;
			if (ip == null || ip.isBlank() || ip.startsWith("localhost") || ip.startsWith("127.")) return null;
		}
		if (!ServerAddress.isValidAddress(ip)) return null;
		try {
			ServerList l = new ServerList(mc);
			l.load();
			ServerData d = l.get(ip);
			if (d != null) return d;
		} catch (RuntimeException ignored) {
			// no readable list: the saved name will do
		}
		return new ServerData(name == null || name.isBlank() ? ip : name, ip, ServerData.Type.OTHER);
	}
}
