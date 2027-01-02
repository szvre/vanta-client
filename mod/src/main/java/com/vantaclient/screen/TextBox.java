package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.input.KeyEvent;

/** A one-line text input drawn in the Vanta style. */
public final class TextBox {
	public String text = "";
	public boolean focused;
	private final String placeholder;
	final TextEdit edit;
	public int x, y, w, h = 20;

	public TextBox(String placeholder, int max, java.util.function.IntPredicate allowed) {
		this.placeholder = placeholder;
		this.edit = new TextEdit(() -> text, t -> text = t, max, allowed);
	}

	public void bounds(int x, int y, int w) { this.x = x; this.y = y; this.w = w; }

	public void render(GuiGraphics g) {
		Ui.round(g, x, y, w, h, 6, 0xFF15151A);
		Ui.outline(g, x, y, w, h, 6, focused ? Ui.alpha(Ui.accent(), 0xC0) : 0xFF26262E);
		if (text.isEmpty() && !focused) Ui.text(g, Ui.clip(placeholder, w - 16), x + 8, y + (h - 8) / 2, Ui.MUTED);
		else edit.render(g, x + 8, y + (h - 8) / 2, w - 16, focused);
	}

	public boolean click(double mx, double my) {
		focused = Ui.inside(mx, my, x, y, w, h);
		if (focused) edit.click(mx);
		return focused;
	}
	public boolean drag(double mx) { return focused && edit.drag(mx); }
	public boolean release() { return edit.release(); }

	public boolean type(String c) {
		if (focused) edit.type(c);
		return focused;
	}

	/** Returns true if the key was used for the text. */
	public boolean key(KeyEvent ev) { return focused && edit.key(ev); }
}
