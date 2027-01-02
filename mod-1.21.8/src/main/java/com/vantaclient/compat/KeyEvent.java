package com.vantaclient.compat;

/** A key press on a screen. Minecraft has such a class since 1.21.9. */
public record KeyEvent(int key, int scancode, int modifiers) {
	public boolean hasShiftDown() { return net.minecraft.client.gui.screens.Screen.hasShiftDown(); }
	public boolean isPaste() { return net.minecraft.client.gui.screens.Screen.isPaste(key); }
	public boolean isCopy() { return net.minecraft.client.gui.screens.Screen.isCopy(key); }
	public boolean isCut() { return net.minecraft.client.gui.screens.Screen.isCut(key); }
	public boolean isSelectAll() { return net.minecraft.client.gui.screens.Screen.isSelectAll(key); }
	/** Enter or space. */
	public boolean isSelection() { return key == 257 || key == 335 || key == 32; }
}
