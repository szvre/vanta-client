package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;

/** A one-line text input drawn in the Vanta style. */
public final class TextBox {
	public String text = "";
	public boolean focused;
	private final String placeholder;
	private final int max;
	private final java.util.function.IntPredicate allowed;
	public int x, y, w, h = 20;

	public TextBox(String placeholder, int max, java.util.function.IntPredicate allowed) {
		this.placeholder = placeholder;
		this.max = max;
		this.allowed = allowed;
	}

	public void bounds(int x, int y, int w) { this.x = x; this.y = y; this.w = w; }

	public void render(GuiGraphics g) {
		Ui.round(g, x, y, w, h, 6, 0xFF15151A);
		Ui.outline(g, x, y, w, h, 6, focused ? Ui.alpha(Ui.accent(), 0xC0) : 0xFF26262E);
		boolean empty = text.isEmpty();
		String s = empty && !focused ? placeholder : text;
		int maxW = w - 16;
		if (empty && !focused) s = Ui.clip(s, maxW); // a hint is read from its start
		while (Ui.width(s) > maxW && s.length() > 1) s = s.substring(1); // keep the end visible
		Ui.text(g, s, x + 8, y + (h - 8) / 2, empty && !focused ? Ui.MUTED : Ui.TEXT);
		if (focused && (System.currentTimeMillis() / 500) % 2 == 0) Ui.rect(g, x + 8 + (empty ? 0 : Ui.width(s)) + 1, y + 5, 1, h - 10, Ui.TEXT);
	}

	public boolean click(double mx, double my) {
		focused = Ui.inside(mx, my, x, y, w, h);
		return focused;
	}

	public boolean type(String c) {
		if (!focused) return false;
		if (text.length() < max && allowed.test(c.codePointAt(0))) text += c;
		return true;
	}

	/** Backspace; returns true if handled. */
	public boolean key(int key) {
		if (!focused) return false;
		if (key == 259 && !text.isEmpty()) { text = text.substring(0, text.length() - 1); return true; }
		return key == 259;
	}
}
