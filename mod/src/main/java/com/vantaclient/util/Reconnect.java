package com.vantaclient.util;

import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;

/** The server you were on or tried to join, for the Reconnect button on the "disconnected" screen. */
public final class Reconnect {
	private Reconnect() {}

	private static ServerData server;

	/** Every try counts, also one that fails. Null for a world of your own or a Realm: those can't be joined by address. */
	public static void trying(ServerData d) { server = d == null || d.isRealm() ? null : d; }

	public static boolean possible() {
		if (server == null || server.ip == null || VantaConfig.get().hideClient) return false;
		if (server.ip.startsWith("127.0.0.1:")) return false; // joined through a Vanta code: that address ended with the connection
		return ServerAddress.isValidAddress(server.ip);
	}

	public static void now(Screen parent) {
		if (possible()) ConnectScreen.startConnecting(parent, Minecraft.getInstance(), ServerAddress.parseString(server.ip), server, false, null);
	}
}
