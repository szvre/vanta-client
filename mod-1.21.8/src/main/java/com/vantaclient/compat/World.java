package com.vantaclient.compat;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.network.chat.Component;

/** 1.21.8 version. */
public final class World {
	private World() {}

	public static void leave(Minecraft mc, Component why) { PauseScreen.disconnectFromWorld(mc, why); }
}
