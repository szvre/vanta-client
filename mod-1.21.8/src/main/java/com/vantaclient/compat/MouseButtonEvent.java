package com.vantaclient.compat;

/** A click on a screen. Minecraft has such a class since 1.21.9. */
public record MouseButtonEvent(double x, double y, MouseButtonInfo info) {
	public int button() { return info.button(); }
	public boolean hasShiftDown() { return net.minecraft.client.gui.screens.Screen.hasShiftDown(); }
}
