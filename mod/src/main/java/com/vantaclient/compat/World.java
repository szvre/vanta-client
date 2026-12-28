package com.vantaclient.compat;

import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

/** Leaving a world or server, like the button in the game menu. Older versions have their own copy. */
public final class World {
	private World() {}

	public static void leave(Minecraft mc, Component why) { mc.disconnectFromWorld(why); }
}
