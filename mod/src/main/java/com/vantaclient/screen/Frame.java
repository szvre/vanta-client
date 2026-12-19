package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;

/** The shared Vanta window: rounded panel, icon + title, optional subtitle, and a close X. */
public final class Frame {
	private Frame() {}

	public static final int HEAD = 34;

	public static void draw(GuiGraphics g, int x, int y, int w, int h, String icon, String title, String sub, int mx, int my) {
		Ui.round(g, x, y, w, h, 10, Ui.alpha(0xFF0C0C10, Math.round(255 * com.vantaclient.config.VantaConfig.get().panelOpacity)));
		Ui.outline(g, x, y, w, h, 10, 0xFF26262E);
		if (icon != null) Ui.icon(g, icon, x + 13, y + 11, 12, Ui.accent());
		int tx = x + (icon != null ? 32 : 14);
		Ui.textBold(g, title, tx, y + 13, Ui.TEXT);
		if (sub != null && !sub.isEmpty()) Ui.text(g, Ui.clip(sub, w / 2), tx + Ui.widthBold(title) + 8, y + 13, Ui.MUTED);
		boolean hx = closeHit(mx, my, x, y, w);
		if (hx) Ui.round(g, x + w - 28, y + 7, 20, 20, 5, 0x22FFFFFF);
		Ui.icon(g, "x", x + w - 24, y + 11, 12, hx ? Ui.TEXT : Ui.MUTED);
		Ui.rect(g, x + 1, y + HEAD, w - 2, 1, 0xFF1F1F26);
	}

	public static boolean closeHit(double mx, double my, int x, int y, int w) {
		return Ui.inside(mx, my, x + w - 28, y + 7, 20, 20);
	}

	/** A header button to the left of the close X; returns its x so more can be placed. */
	public static int headerButton(GuiGraphics g, int right, int y, String icon, String label, boolean primary, int mx, int my) {
		int w = Ui.width(label) + 28;
		int x = right - w;
		Ui.iconButton(g, x, y + 8, w, 18, icon, label, primary, Ui.inside(mx, my, x, y + 8, w, 18));
		return x;
	}

	public static int headerButtonWidth(String label) {
		return Ui.width(label) + 28;
	}
}
