package com.vantaclient.screen;

import com.vantaclient.hud.Setting;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.input.KeyEvent;

import java.util.List;

/**
 * Renders a list of settings as rows (label on the left, control on the right) and handles
 * their input. Used by the Vanta menu and by the HUD editor's side panel.
 */
public final class SettingsPanel {
	public static final int ROW = 20;
	public static final int CARD = 32;
	private static final int[] SWATCHES = {
			0xFFFFFFFF, 0xFFECECF1, 0xFFA5A5B0, 0xFF55555F, 0xFF000000, 0xFF7C8CFF, 0xFFA78BFA, 0xFF60A5FA,
			0xFF5EEAD4, 0xFF4ADE80, 0xFFFACC15, 0xFFFB923C, 0xFFF87171, 0xFFF472B6, 0xFFFF5555, 0xFF55FFFF};

	private List<Setting<?>> settings = List.of();
	private int x, y, w, h;
	private int scroll;
	private String expanded; // colour picker open for this key
	private Setting.Num dragging;
	private int dragX, dragW;
	private Setting.Text editing;
	private TextEdit edit;
	private Setting.Color dragAlpha;
	private int alphaX, alphaW;
	private Runnable onChange = () -> {};

	public void set(List<Setting<?>> settings, Runnable onChange) {
		if (this.settings != settings) {
			scroll = 0;
			expanded = null;
			editing = null;
		}
		this.settings = settings;
		this.onChange = onChange;
	}

	public void bounds(int x, int y, int w, int h) {
		this.x = x; this.y = y; this.w = w; this.h = h;
	}

	private int rowHeight(Setting<?> s) {
		if (!s.shownIf.getAsBoolean()) return 0;
		if (s instanceof Setting.Header) return 18;
		if (s instanceof Setting.Card) return CARD + 4;
		if (s instanceof Setting.Text) return ROW + 18; // its name above, the field below it
		return s.key.equals(expanded) ? ROW + 30 : ROW;
	}

	public int contentHeight() {
		int t = 0;
		for (Setting<?> s : settings) t += rowHeight(s);
		return t;
	}

	public void render(GuiGraphics g, int mx, int my) {
		scroll = Math.max(0, Math.min(scroll, Math.max(0, contentHeight() - h)));
		g.enableScissor(x, y, x + w, y + h);
		int ry = y - scroll;
		for (Setting<?> s : settings) {
			int rh = rowHeight(s);
			if (rh > 0 && ry + rh >= y && ry <= y + h) {
				if (s instanceof Setting.Header) Ui.textBold(g, fit(s.label, w - 12), x + 4, ry + 7, Ui.accent());
				else if (s instanceof Setting.Card c) renderCard(g, c, ry, mx, my);
				else renderRow(g, s, ry, mx, my);
			}
			ry += rh;
		}
		g.disableScissor();
		// scrollbar
		int ch = contentHeight();
		if (ch > h) {
			int bh = Math.max(16, h * h / ch);
			int by = y + (int) ((h - bh) * (scroll / (float) (ch - h)));
			Ui.round(g, x + w - 2, by, 2, bh, 1, 0x40FFFFFF);
		}
	}

	private void renderRow(GuiGraphics g, Setting<?> s, int ry, int mx, int my) {
		boolean hover = Ui.inside(mx, my, x, ry, w, s instanceof Setting.Text ? ROW + 18 : ROW);
		if (hover) Ui.round(g, x, ry, w - 4, s instanceof Setting.Text ? ROW + 18 : ROW, 4, 0x0EFFFFFF);
		int cx = x + w - 10; // right edge for controls
		int ty = ry + (ROW - 8) / 2;
		if (s instanceof Setting.Action a) {
			int bw = Math.min(w - 12, Math.max(80, Ui.width(a.label) + 16));
			Ui.button(g, x + 4, ry + 2, bw, ROW - 4, fit(a.label, bw - 12), false, hover);
			return;
		}
		int avail = w - 22 - controlWidth(s);
		String label = Ui.width(s.label) <= avail ? s.label : Ui.font().plainSubstrByWidth(s.label, Math.max(0, avail - Ui.width("…"))) + "…";
		Ui.text(g, label, x + 6, ty, Ui.TEXT_2, false);
		if (s instanceof Setting.Bool b) {
			Ui.toggle(g, cx - 22, ry + 4, b.get(), hover ? 1 : 0);
		} else if (s instanceof Setting.Num n) {
			String v = n.display();
			int vw = Ui.width(v);
			int sw = sliderW(n);
			Ui.slider(g, cx - vw - 6 - sw, ry + 5, sw, (n.get() - n.min) / (n.max - n.min));
			Ui.text(g, v, cx - vw, ty, Ui.TEXT, false);
		} else if (s instanceof Setting.Color c) {
			String hx = colorText(c);
			int hw = Ui.width(hx);
			Ui.text(g, hx, cx - hw, ty, Ui.MUTED, false);
			int sx = cx - hw - 18;
			Ui.round(g, sx, ry + 4, 12, 12, 3, 0xFF2A2A32);
			Ui.round(g, sx + 1, ry + 5, 10, 10, 2, c.get());
			if (c.key.equals(expanded)) {
				int py = ry + ROW + 2;
				int px = x + 6;
				for (int i = 0; i < SWATCHES.length; i++) {
					int col = (SWATCHES[i] & 0x00FFFFFF) | (c.get() & 0xFF000000);
					int bx = px + i * 13;
					if (bx + 11 > x + w - 8) break;
					Ui.round(g, bx, py, 11, 11, 3, col | 0xFF000000);
					if (((c.get() ^ col) & 0x00FFFFFF) == 0) Ui.outline(g, bx - 1, py - 1, 13, 13, 3, Ui.TEXT);
				}
				int ay = py + 15;
				Ui.text(g, "Opacity", px, ay, Ui.MUTED, false);
				int aw = Math.max(40, w - 70);
				Ui.slider(g, px + 44, ay - 3, aw, (c.get() >>> 24) / 255f);
			}
		} else if (s instanceof Setting.Choice ch) {
			String v = "‹ " + ch.options[Math.floorMod(ch.get(), ch.options.length)] + " ›";
			Ui.text(g, v, cx - Ui.width(v), ty, Ui.TEXT, false);
		} else if (s instanceof Setting.Text t) {
			int fx = x + 5, fy = ry + ROW - 2, fw = cx - fx;
			boolean focus = editing == t;
			Ui.round(g, fx, fy, fw, 17, 3, 0xFF0B0B0E);
			Ui.outline(g, fx, fy, fw, 17, 3, focus ? Ui.accent() : Ui.BORDER);
			if (focus) edit.render(g, fx + 5, fy + 5, fw - 10, true);
			else if (t.value != null) new TextEdit(t.shown, t.typed, t.maxLength, c -> true, t.value).render(g, fx + 5, fy + 5, fw - 10, false);
			else Ui.text(g, Ui.clip(t.get(), fw - 10), fx + 5, fy + 5, Ui.TEXT, false);
		}
	}

	/** s shortened with an ellipsis to fit maxW (text never runs outside the panel). */
	static String fit(String s, int maxW) {
		if (maxW <= 0) return "";
		if (Ui.width(s) <= maxW) return s;
		return Ui.font().plainSubstrByWidth(s, Math.max(0, maxW - Ui.width("…"))).stripTrailing() + "…";
	}

	private void renderCard(GuiGraphics g, Setting.Card c, int ry, int mx, int my) {
		int cx = x + 2, cw = w - 8, cy = ry + 2;
		boolean sel = c.selected.getAsBoolean();
		boolean hover = Ui.inside(mx, my, cx, cy, cw, CARD);
		int bg = sel ? Ui.mix(0xFF16161C, Ui.accent(), 0.16f) : hover ? 0xFF1C1C23 : 0xFF141419;
		Ui.round(g, cx, cy, cw, CARD, 6, bg);
		Ui.outline(g, cx, cy, cw, CARD, 6, sel ? Ui.accent() : hover ? 0xFF3A3A44 : Ui.BORDER);
		// selected = accent border and tint (no dot)
		int tx = cx + 10, tw = cx + cw - 8 - tx;
		int tagW = c.tag == null ? 0 : Ui.width(c.tag) + 10;
		Ui.text(g, fit(c.label, tw - tagW - 4), tx, cy + 6, Ui.TEXT, false);
		if (c.tag != null) {
			int gx = tx + Math.min(Ui.width(c.label), tw - tagW - 4) + 6;
			Ui.round(g, gx, cy + 4, tagW, 12, 4, Ui.mix(0xFF16161C, Ui.accent(), 0.35f));
			Ui.text(g, c.tag, gx + 5, cy + 6, Ui.TEXT, false);
		}
		Ui.text(g, fit(c.description.get(), tw), tx, cy + 19, Ui.MUTED, false);
	}

	private static String colorText(int argb) {
		String rgb = String.format("#%06X", argb & 0xFFFFFF);
		int a = argb >>> 24;
		return a == 255 ? rgb : rgb + " " + Math.round(a / 2.55f) + "%";
	}

	/** The slider gives way before its label is cut off. */
	private int sliderW(Setting.Num n) { return Math.max(34, Math.min(70, w - 36 - Ui.width(n.label) - Ui.width(n.display()))); }

	/** The colour's code, left out when the label needs the room (the swatch says it too). */
	private String colorText(Setting.Color c) {
		String s = colorText(c.get());
		return Ui.width(c.label) + Ui.width(s) + 44 <= w ? s : "";
	}

	/** Width the row's control takes on the right, so the label can be shortened to fit. */
	private int controlWidth(Setting<?> s) {
		if (s instanceof Setting.Bool) return 24;
		if (s instanceof Setting.Num n) return sliderW(n) + 6 + Ui.width(n.display());
		if (s instanceof Setting.Color c) return 18 + Ui.width(colorText(c));
		if (s instanceof Setting.Choice ch) return Ui.width("‹ " + ch.options[Math.floorMod(ch.get(), ch.options.length)] + " ›");
		return 0;
	}

	// ---------------- input ----------------
	private Setting<?> rowAt(double my, int[] rowY) {
		int ry = y - scroll;
		for (Setting<?> s : settings) {
			int rh = rowHeight(s);
			if (my >= ry && my < ry + rh) {
				rowY[0] = ry;
				return s;
			}
			ry += rh;
		}
		return null;
	}

	public boolean mouseClicked(double mx, double my, int button) {
		if (!Ui.inside(mx, my, x, y, w, h)) {
			editing = null;
			return false;
		}
		int[] ry = new int[1];
		Setting<?> s = rowAt(my, ry);
		if (s == null || s instanceof Setting.Header) return true;
		int cx = x + w - 10;
		if (!(s instanceof Setting.Text)) editing = null;
		if (s instanceof Setting.Card c) {
			c.run.run();
		} else if (s instanceof Setting.Action a) {
			a.run.run();
		} else if (s instanceof Setting.Bool b) {
			b.set(!b.get());
		} else if (s instanceof Setting.Num n) {
			String v = n.display();
			int sw = sliderW(n);
			int sx = cx - Ui.width(v) - 6 - sw;
			if (mx >= sx - 4 && mx <= sx + sw + 4) {
				dragging = n;
				dragX = sx;
				dragW = sw;
				dragNum(mx);
			} else if (button == 1) n.set(n.clamp(n.min));
		} else if (s instanceof Setting.Color c) {
			if (my < ry[0] + ROW) {
				expanded = c.key.equals(expanded) ? null : c.key;
			} else {
				int py = ry[0] + ROW + 2, px = x + 6;
				if (my >= py && my < py + 11) {
					int i = (int) ((mx - px) / 13);
					if (i >= 0 && i < SWATCHES.length && mx - px - i * 13 < 11) c.set((SWATCHES[i] & 0x00FFFFFF) | (c.get() & 0xFF000000));
				} else {
					int aw = Math.max(40, w - 70);
					alphaX = px + 44;
					alphaW = aw;
					dragAlpha = c;
					dragAlpha(mx);
				}
			}
		} else if (s instanceof Setting.Choice ch) {
			ch.cycle(mx < cx - 30 && button == 0 ? -1 : button == 1 ? -1 : 1);
		} else if (s instanceof Setting.Text t) {
			if (editing != t) {
				editing = t;
				edit = new TextEdit(t.shown, t.typed, t.maxLength, c -> true, t.value);
				edit.at(x + 10, cx - x - 15);
			}
			edit.click(mx);
		}
		onChange.run();
		return true;
	}

	private void dragNum(double mx) {
		float t = (float) ((mx - dragX) / dragW);
		dragging.set(dragging.clamp(dragging.min + (dragging.max - dragging.min) * Math.max(0, Math.min(1, t)))); // saved when the click ends, not on every mouse move
	}

	private void dragAlpha(double mx) {
		float t = (float) Math.max(0, Math.min(1, (mx - alphaX) / alphaW));
		int a = Math.round(t * 255);
		dragAlpha.set((dragAlpha.get() & 0x00FFFFFF) | (a << 24));
	}

	public boolean mouseDragged(double mx, double my) {
		if (editing != null && edit.drag(mx)) return true;
		if (dragging != null) { dragNum(mx); return true; }
		if (dragAlpha != null) { dragAlpha(mx); return true; }
		return false;
	}

	public boolean mouseReleased() {
		if (editing != null && edit.release()) return false; // nothing to save
		boolean was = dragging != null || dragAlpha != null;
		dragging = null;
		dragAlpha = null;
		return was;
	}

	public boolean mouseScrolled(double mx, double my, double amount) {
		if (!Ui.inside(mx, my, x, y, w, h)) return false;
		scroll -= (int) (amount * 18);
		return true;
	}

	public boolean charTyped(String chars) {
		if (editing == null) return false;
		edit.type(chars);
		onChange.run();
		return true;
	}

	/** @return true when the key was used. */
	public boolean keyPressed(KeyEvent ev) {
		if (editing == null) return false;
		int key = com.vantaclient.util.Keys.of(ev);
		if (edit.key(ev)) {
			onChange.run();
			return true;
		}
		if (key == 257 || key == 335 || key == 256) { // enter, keypad enter, escape
			editing = null;
			return true;
		}
		return true; // swallow other keys while typing (so Right Shift / E don't close the screen)
	}

	public boolean isTyping() { return editing != null; }

	/** Developer self-test: where a row's control is ({x, y}), scrolled into view. */
	public int[] rowForTest(String key) {
		int ry = 0;
		for (Setting<?> s : settings) {
			if (s.key.equals(key)) {
				scroll = Math.max(0, Math.min(ry, contentHeight() - h));
				return new int[]{x + 10, y + ry - scroll + (s instanceof Setting.Text ? ROW + 6 : ROW / 2)};
			}
			ry += rowHeight(s);
		}
		return null;
	}
	public int letterForTest(int i) { return edit.xOf(i); }
	public int cursorForTest() { return edit == null ? -1 : edit.cursor(); }
}
