package com.vantaclient.compat;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

/** Whether typed letters should reach a screen. Minecraft 1.21.11 always sends them; 26.3 has its own version of this file. */
public final class TextInput {
	private TextInput() {}

	/** For the developer test. */
	public static String state(Minecraft mc) { return "always on"; }

	/** Every frame, from screens that draw their own text fields. */
	public static void want(Minecraft mc, Screen screen, boolean typing) {}
}
