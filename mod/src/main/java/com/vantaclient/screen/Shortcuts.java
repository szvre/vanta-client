package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

import java.nio.file.Files;
import java.nio.file.Path;

/** Buttons shared by the title screen, the pause menu and the Vanta menu. */
public final class Shortcuts {
	private Shortcuts() {}

	public static boolean hasModMenu() {
		return FabricLoader.getInstance().isModLoaded("modmenu");
	}

	/** Mod Menu's mod list (it ships with Vanta); the mods folder if it isn't installed. */
	public static void openMods(Screen parent) {
		Minecraft mc = Minecraft.getInstance();
		if (hasModMenu()) {
			try {
				Object s = Class.forName("com.terraformersmc.modmenu.gui.ModsScreen").getConstructor(Screen.class).newInstance(parent);
				mc.setScreen((Screen) s);
				return;
			} catch (ReflectiveOperationException | RuntimeException ignored) {
				// a Mod Menu version with another constructor: fall back to the folder
			}
		}
		openFolder("mods");
	}

	public static void openFolder(String sub) {
		Path p = Minecraft.getInstance().gameDirectory.toPath().resolve(sub);
		try {
			Files.createDirectories(p);
		} catch (Exception ignored) {
		}
		Ui.openFolder(p);
	}
}
