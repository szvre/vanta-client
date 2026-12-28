package com.vantaclient.compat;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

/**
 * Whether typed letters should reach a screen. Since Minecraft uses SDL, letters only arrive while text input is
 * switched on. Its own text fields do that when they get the focus; Vanta draws its fields itself and has to ask.
 */
public final class TextInput {
	private TextInput() {}
	private static int asked;

	/** For the developer test: is text input on, and does the window have the keyboard. */
	public static String state(Minecraft mc) {
		long w = mc.getWindow().handle();
		String field;
		try {
			var m = mc.textInputManager();
			var on = m.getClass().getDeclaredField("textInputEnabled"); on.setAccessible(true);
			var who = m.getClass().getDeclaredField("owner"); who.setAccessible(true);
			field = "minecraft thinks " + on.get(m) + " for " + who.get(m) + ", asked " + asked + ", ";
		} catch (ReflectiveOperationException e) { field = e + ", "; }
		return field + "on " + org.lwjgl.sdl.SDLKeyboard.SDL_TextInputActive(w) + ", keyboard " + (org.lwjgl.sdl.SDLKeyboard.SDL_GetKeyboardFocus() == w);
	}

	/** Every frame, from screens that draw their own text fields. Minecraft switches it off itself when the screen changes. */
	public static void want(Minecraft mc, Screen screen, boolean typing) {
		asked++;
		mc.textInputManager().onTextInputFocusChange(screen, typing);
	}
}
