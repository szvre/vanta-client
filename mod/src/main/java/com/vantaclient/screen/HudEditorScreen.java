package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.Setting;
import com.vantaclient.hud.VanillaElement;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * The layout editor. Vanta modules are drawn live by Hud.render (in preview mode while this
 * screen is open); this screen draws selection boxes, snapping guides, a toolbar and a side panel,
 * and moves/resizes modules and vanilla HUD parts.
 *
 * Mouse: drag to move, drag the corner handle to resize, scroll over an element to resize.
 * Keys: arrows nudge (Shift = 10 px), Delete removes, Esc goes back, Right Shift closes.
 */
public final class HudEditorScreen extends Screen {
	private static final int SNAP = 4;
	private static final int HANDLE = 6;

	private final Screen parent;
	private final SettingsPanel panel = new SettingsPanel();

	private HudModule selModule;
	private VanillaElement selVanilla;
	private enum Panel { NONE, MODULES, SETTINGS }
	private Panel panelMode = Panel.NONE;
	private int listScroll;

	// drag state
	private enum Drag { NONE, MOVE, RESIZE }
	private Drag drag = Drag.NONE;
	private double grabX, grabY;
	private float startScale;
	private int startW, startDx, startDy;
	private double startMx, startMy;
	private final List<int[]> guides = new ArrayList<>(); // {vertical?1:0, pos}

	// layout of chrome
	private int tbX, tbY = 4, tbW, tbH = 18;
	private int pX, pY, pW = 196, pH;

	public HudEditorScreen(Screen parent) {
		super(Component.literal("Vanta HUD editor"));
		this.parent = parent;
	}

	/** Developer self-test: editor opened with a module selected and its settings panel showing. */
	public static HudEditorScreen forTest(HudModule m) {
		HudEditorScreen s = new HudEditorScreen(null);
		s.selModule = m;
		s.panelMode = Panel.SETTINGS;
		return s;
	}

	@Override public boolean isPauseScreen() { return false; }

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		g.fill(0, 0, width, height, 0x38000000);
		// faint centre lines help with placement
		int c = 0x14FFFFFF;
		g.fill(width / 2, 0, width / 2 + 1, height, c);
		g.fill(0, height / 2, width, height / 2 + 1, c);
	}

	// ---------------- toolbar ----------------
	private static final String[] TOOLS = {"Modules", "Settings", "Snap", "Reset", "Remove", "Done"};

	private int toolWidth(int i) { return Ui.width(TOOLS[i]) + (i == 2 ? 26 : 14); }

	private void layoutToolbar() {
		int w = 6;
		for (int i = 0; i < TOOLS.length; i++) w += toolWidth(i) + 4;
		tbW = w + 2;
		tbX = (width - tbW) / 2;
	}

	private void layoutPanel() {
		pH = Math.min(height - 40, 260);
		pY = 28;
		boolean left = false;
		int[] b = selectionBox();
		if (b != null) left = b[0] + b[2] / 2 > width / 2;
		pX = left ? 6 : width - pW - 6;
	}

	private int[] selectionBox() {
		if (selModule != null) {
			return new int[]{selModule.screenX(width, true), selModule.screenY(height, true), selModule.width(true), selModule.height(true)};
		}
		if (selVanilla != null) return selVanilla.box(width, height);
		return null;
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		com.vantaclient.compat.TextInput.want(minecraft, this, panel.isTyping());
		layoutToolbar();
		layoutPanel();
		boolean dragging = drag != Drag.NONE;

		// vanilla element boxes
		for (VanillaElement e : VanillaElement.values()) {
			int[] b = e.box(width, height);
			boolean sel = e == selVanilla;
			boolean hv = !dragging && hitVanilla(mx, my) == e && hitModule(mx, my) == null;
			int col = sel ? Ui.accent() : hv ? 0xC0FFFFFF : e.visible ? 0x50FFFFFF : 0x30F87171;
			dashed(g, b[0], b[1], b[2], b[3], col);
			if (sel || hv || !e.visible) {
				String t = e.label + (e.visible ? "" : " (hidden)");
				Ui.textScaled(g, t, b[0] + 2, b[1] + 2, 0.65f, e.visible ? Ui.TEXT_2 : Ui.BAD, true);
			}
			if (sel) handle(g, b);
		}

		// module boxes
		for (HudModule m : Hud.MODULES) {
			if (!m.enabled) continue;
			int x = m.screenX(width, true), y = m.screenY(height, true), w = m.width(true), h = m.height(true);
			boolean sel = m == selModule;
			boolean hv = !dragging && hitModule(mx, my) == m;
			if (sel) Ui.outline(g, x - 1, y - 1, w + 2, h + 2, 2, Ui.accent());
			else if (hv) Ui.outline(g, x - 1, y - 1, w + 2, h + 2, 2, 0xB0FFFFFF);
			else Ui.outline(g, x - 1, y - 1, w + 2, h + 2, 2, 0x30FFFFFF);
			if (sel) handle(g, new int[]{x, y, w, h});
		}

		// snapping guides
		for (int[] gd : guides) {
			if (gd[0] == 1) g.fill(gd[1], 0, gd[1] + 1, height, Ui.alpha(Ui.accent(), 0xB0));
			else g.fill(0, gd[1], width, gd[1] + 1, Ui.alpha(Ui.accent(), 0xB0));
		}

		if (dragging) {
			int[] b = selectionBox();
			if (b != null) {
				String info = b[0] + ", " + b[1] + "  ·  " + b[2] + "×" + b[3];
				int iw = Ui.width(info) + 8;
				int ix = Math.max(2, Math.min(width - iw - 2, b[0]));
				int iy = b[1] > 14 ? b[1] - 13 : b[1] + b[3] + 3;
				Ui.round(g, ix, iy, iw, 11, 3, 0xE00B0B0E);
				Ui.text(g, info, ix + 4, iy + 2, Ui.TEXT, false);
			}
			return; // keep the screen clear while dragging
		}

		renderToolbar(g, mx, my);
		if (panelMode == Panel.MODULES) renderModuleList(g, mx, my);
		else if (panelMode == Panel.SETTINGS) renderSettings(g, mx, my);

		if (selModule == null && selVanilla == null && panelMode == Panel.NONE) {
			String hint = "Click an element to select it · drag to move · drag the corner or scroll to resize";
			Ui.textScaled(g, hint, (width - Ui.width(hint) * 0.75f) / 2f, height - 54, 0.75f, Ui.TEXT_2, true);
		}
	}

	private void dashed(GuiGraphics g, int x, int y, int w, int h, int c) {
		for (int i = 0; i < w; i += 6) {
			int l = Math.min(3, w - i);
			g.fill(x + i, y, x + i + l, y + 1, c);
			g.fill(x + i, y + h - 1, x + i + l, y + h, c);
		}
		for (int i = 0; i < h; i += 6) {
			int l = Math.min(3, h - i);
			g.fill(x, y + i, x + 1, y + i + l, c);
			g.fill(x + w - 1, y + i, x + w, y + i + l, c);
		}
	}

	private void handle(GuiGraphics g, int[] b) {
		int hx = b[0] + b[2] - HANDLE / 2, hy = b[1] + b[3] - HANDLE / 2;
		Ui.round(g, hx, hy, HANDLE, HANDLE, 2, Ui.TEXT);
		Ui.outline(g, hx, hy, HANDLE, HANDLE, 2, Ui.accent());
	}

	private void renderToolbar(GuiGraphics g, int mx, int my) {
		Ui.round(g, tbX, tbY, tbW, tbH + 4, 6, 0xE80B0B0E);
		Ui.outline(g, tbX, tbY, tbW, tbH + 4, 6, Ui.BORDER);
		int x = tbX + 4;
		for (int i = 0; i < TOOLS.length; i++) {
			int w = toolWidth(i);
			boolean hv = Ui.inside(mx, my, x, tbY + 2, w, tbH);
			boolean on = (i == 0 && panelMode == Panel.MODULES) || (i == 1 && panelMode == Panel.SETTINGS);
			boolean disabled = (i == 1 || i == 3 || i == 4) && selModule == null && selVanilla == null;
			int bg = i == 5 ? Ui.accent() : i == 4 && hv && !disabled ? Ui.alpha(Ui.BAD, 0x50) : on ? Ui.alpha(Ui.accent(), 0x40) : hv && !disabled ? Ui.PANEL_3 : 0;
			if (i == 5 && hv) bg = Ui.mix(bg, 0xFFFFFFFF, 0.12f);
			if (bg != 0) Ui.round(g, x, tbY + 2, w, tbH, 4, bg);
			int tc = i == 5 ? 0xFF0B0B10 : disabled ? Ui.MUTED : i == 4 ? 0xFFFCA5A5 : Ui.TEXT;
			if (i == 2) {
				Ui.text(g, TOOLS[i], x + 6, tbY + 7, tc, false);
				boolean snap = VantaConfig.get().snapping;
				Ui.round(g, x + w - 16, tbY + 6, 10, 10, 3, snap ? Ui.accent() : Ui.PANEL_3);
			} else {
				Ui.textCentered(g, TOOLS[i], x + w / 2, tbY + 7, tc, false);
			}
			x += w + 4;
		}
	}

	private int toolAt(double mx, double my) {
		int x = tbX + 4;
		for (int i = 0; i < TOOLS.length; i++) {
			int w = toolWidth(i);
			if (Ui.inside(mx, my, x, tbY + 2, w, tbH)) return i;
			x += w + 4;
		}
		return -1;
	}

	private void panelFrame(GuiGraphics g, String title) {
		Ui.round(g, pX, pY, pW, pH, 6, 0xF00B0B0E);
		Ui.outline(g, pX, pY, pW, pH, 6, Ui.BORDER);
		Ui.text(g, title, pX + 8, pY + 7, Ui.TEXT, false);
		Ui.rect(g, pX + 1, pY + 19, pW - 2, 1, Ui.BORDER);
	}

	private static final int ROW = 16;

	private void renderModuleList(GuiGraphics g, int mx, int my) {
		panelFrame(g, "Modules");
		int top = pY + 22, h = pH - 26;
		int total = Hud.MODULES.size() * ROW;
		listScroll = Math.max(0, Math.min(listScroll, Math.max(0, total - h)));
		g.enableScissor(pX, top, pX + pW, top + h);
		int y = top - listScroll;
		for (HudModule m : Hud.MODULES) {
			boolean hv = Ui.inside(mx, my, pX + 3, y, pW - 6, ROW) && my >= top && my < top + h;
			if (m == selModule) Ui.round(g, pX + 3, y, pW - 6, ROW, 3, Ui.alpha(Ui.accent(), 0x26));
			else if (hv) Ui.round(g, pX + 3, y, pW - 6, ROW, 3, 0x12FFFFFF);
			Ui.text(g, m.name, pX + 8, y + 4, m.enabled ? Ui.TEXT : Ui.MUTED, false);
			Ui.toggle(g, pX + pW - 30, y + 2, m.enabled, hv ? 1 : 0);
			y += ROW;
		}
		g.disableScissor();
	}

	private List<Setting<?>> vanillaSettings(VanillaElement e) {
		List<Setting<?>> l = new ArrayList<>();
		l.add(new Setting.Bool("visible", "Show", () -> e.visible, v -> e.visible = v));
		l.add(new Setting.Num("scale", "Size", 0.5f, 2.5f, 0.05f, "x", () -> e.scale, v -> e.scale = v));
		l.add(new Setting.Num("dx", "Move X", -400, 400, 1, "px", () -> (float) e.dx, v -> e.dx = Math.round(v)));
		l.add(new Setting.Num("dy", "Move Y", -300, 300, 1, "px", () -> (float) e.dy, v -> e.dy = Math.round(v)));
		l.add(new Setting.Action("reset", "Reset to vanilla", e::reset));
		return l;
	}

	private List<Setting<?>> vanillaCache;
	private VanillaElement vanillaCacheFor;

	private void renderSettings(GuiGraphics g, int mx, int my) {
		if (selModule != null) {
			panelFrame(g, selModule.name);
			panel.set(selModule.settings(), () -> {});
		} else if (selVanilla != null) {
			panelFrame(g, selVanilla.label);
			if (vanillaCacheFor != selVanilla) {
				vanillaCache = vanillaSettings(selVanilla);
				vanillaCacheFor = selVanilla;
			}
			panel.set(vanillaCache, () -> {});
		} else {
			panelMode = Panel.NONE;
			return;
		}
		panel.bounds(pX + 2, pY + 22, pW - 4, pH - 26);
		panel.render(g, mx, my);
	}

	// ---------------- hit testing ----------------
	private HudModule hitModule(double mx, double my) {
		for (int i = Hud.MODULES.size() - 1; i >= 0; i--) {
			HudModule m = Hud.MODULES.get(i);
			if (!m.enabled) continue;
			if (Ui.inside(mx, my, m.screenX(width, true) - 1, m.screenY(height, true) - 1, m.width(true) + 2, m.height(true) + 2)) return m;
		}
		return null;
	}

	private VanillaElement hitVanilla(double mx, double my) {
		VanillaElement best = null;
		int bestArea = Integer.MAX_VALUE;
		for (VanillaElement e : VanillaElement.values()) {
			int[] b = e.box(width, height);
			if (Ui.inside(mx, my, b[0], b[1], b[2], b[3]) && b[2] * b[3] < bestArea) {
				best = e;
				bestArea = b[2] * b[3];
			}
		}
		return best;
	}

	private boolean onHandle(double mx, double my) {
		int[] b = selectionBox();
		if (b == null) return false;
		int hx = b[0] + b[2] - HANDLE / 2, hy = b[1] + b[3] - HANDLE / 2;
		return Ui.inside(mx, my, hx - 2, hy - 2, HANDLE + 4, HANDLE + 4);
	}

	private boolean inChrome(double mx, double my) {
		if (Ui.inside(mx, my, tbX, tbY, tbW, tbH + 4)) return true;
		return panelMode != Panel.NONE && Ui.inside(mx, my, pX, pY, pW, pH);
	}

	private void select(HudModule m, VanillaElement e) {
		selModule = m;
		selVanilla = e;
	}

	// ---------------- input ----------------
	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		int button = Keys.button(ev.button());
		int tool = toolAt(mx, my);
		if (tool >= 0) {
			switch (tool) {
				case 0 -> panelMode = panelMode == Panel.MODULES ? Panel.NONE : Panel.MODULES;
				case 1 -> { if (selModule != null || selVanilla != null) panelMode = panelMode == Panel.SETTINGS ? Panel.NONE : Panel.SETTINGS; }
				case 2 -> VantaConfig.get().snapping = !VantaConfig.get().snapping;
				case 3 -> {
					if (selModule != null) Hud.reset(selModule);
					else if (selVanilla != null) selVanilla.reset();
				}
				case 4 -> removeSelection();
				case 5 -> onClose();
			}
			return true;
		}
		if (panelMode == Panel.MODULES && Ui.inside(mx, my, pX, pY, pW, pH)) {
			int top = pY + 22;
			int i = (int) ((my - top + listScroll) / ROW);
			if (my >= top && i >= 0 && i < Hud.MODULES.size()) {
				HudModule m = Hud.MODULES.get(i);
				if (mx >= pX + pW - 34) {
					m.enabled = !m.enabled;
					if (!m.enabled && selModule == m) select(null, null);
				} else {
					m.enabled = true;
					select(m, null);
				}
			}
			return true;
		}
		if (panelMode == Panel.SETTINGS && Ui.inside(mx, my, pX, pY, pW, pH)) {
			panel.mouseClicked(mx, my, button);
			return true;
		}
		if (button == 0 && onHandle(mx, my)) {
			startDrag(Drag.RESIZE, mx, my);
			return true;
		}
		HudModule m = hitModule(mx, my);
		VanillaElement e = m == null ? hitVanilla(mx, my) : null;
		if (m == null && e == null) {
			select(null, null);
			if (panelMode == Panel.SETTINGS) panelMode = Panel.NONE;
			return true;
		}
		select(m, e);
		if (button == 1) {
			panelMode = Panel.SETTINGS;
			return true;
		}
		if (button == 0) startDrag(Drag.MOVE, mx, my);
		return true;
	}

	/** At least a corner stays on the screen, so it can be picked up again. */
	private void keepInView(VanillaElement e) {
		int[] b = e.box(width, height);
		e.dx += Math.max(0, 16 - b[0] - b[2]) - Math.max(0, b[0] - (width - 16));
		e.dy += Math.max(0, 12 - b[1] - b[3]) - Math.max(0, b[1] - (height - 12));
	}

	private void startDrag(Drag kind, double mx, double my) {
		drag = kind;
		startMx = mx;
		startMy = my;
		int[] b = selectionBox();
		grabX = mx - b[0];
		grabY = my - b[1];
		startW = Math.max(1, b[2]);
		if (selModule != null) startScale = selModule.scale;
		if (selVanilla != null) {
			startScale = selVanilla.scale;
			startDx = selVanilla.dx;
			startDy = selVanilla.dy;
		}
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent ev, double dx, double dy) {
		if (panel.mouseDragged(ev.x(), ev.y())) return true;
		double mx = ev.x(), my = ev.y();
		if (drag == Drag.MOVE) {
			guides.clear();
			if (selModule != null) {
				int w = selModule.width(true), h = selModule.height(true);
				int nx = (int) Math.round(mx - grabX), ny = (int) Math.round(my - grabY);
				if (VantaConfig.get().snapping && !ev.hasShiftDown()) {
					nx = snapAxis(nx, w, width, true, selModule);
					ny = snapAxis(ny, h, height, false, selModule);
				}
				nx = Math.max(0, Math.min(width - w, nx));
				ny = Math.max(0, Math.min(height - h, ny));
				selModule.setScreenPos(nx, ny, width, height, true);
			} else if (selVanilla != null) {
				int ndx = startDx + (int) Math.round(mx - startMx);
				int ndy = startDy + (int) Math.round(my - startMy);
				if (VantaConfig.get().snapping && !ev.hasShiftDown()) {
					if (Math.abs(ndx) <= SNAP) { ndx = 0; guides.add(new int[]{1, width / 2}); }
					if (Math.abs(ndy) <= SNAP) ndy = 0;
				}
				selVanilla.dx = ndx;
				selVanilla.dy = ndy;
				keepInView(selVanilla);
			}
			return true;
		}
		if (drag == Drag.RESIZE) {
			float factor = (float) ((startW + (mx - startMx)) / startW);
			if (selModule != null) {
				int x0 = selModule.screenX(width, true), y0 = selModule.screenY(height, true);
				float s = Math.max(0.5f, Math.min(3f, Math.round(startScale * factor * 20f) / 20f));
				selModule.scale = s;
				selModule.setScreenPos(x0, y0, width, height, true); // keep the top-left corner in place
			} else if (selVanilla != null) {
				selVanilla.scale = Math.max(0.5f, Math.min(2.5f, Math.round(startScale * factor * 20f) / 20f));
			}
			return true;
		}
		return super.mouseDragged(ev, dx, dy);
	}

	/** Snaps one axis to the screen edges, the centre, and other modules' edges/centres. */
	private int snapAxis(int pos, int size, int screen, boolean vertical, HudModule self) {
		List<Integer> targets = new ArrayList<>();
		targets.add(2);
		targets.add(screen - 2);
		targets.add(screen / 2);
		for (HudModule o : Hud.MODULES) {
			if (o == self || !o.enabled) continue;
			int p = vertical ? o.screenX(width, true) : o.screenY(height, true);
			int s = vertical ? o.width(true) : o.height(true);
			targets.add(p);
			targets.add(p + s);
			targets.add(p + s / 2);
		}
		int best = pos, bestDist = SNAP + 1, line = -1;
		int[] edges = {0, size, size / 2};
		for (int t : targets) {
			for (int edge : edges) {
				int d = Math.abs(pos + edge - t);
				if (d < bestDist) {
					bestDist = d;
					best = t - edge;
					line = t;
				}
			}
		}
		if (line >= 0) guides.add(new int[]{vertical ? 1 : 0, line});
		return best;
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent ev) {
		panel.mouseReleased();
		drag = Drag.NONE;
		guides.clear();
		return true;
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		if (panelMode == Panel.MODULES && Ui.inside(mx, my, pX, pY, pW, pH)) {
			listScroll -= (int) (sy * 16);
			return true;
		}
		if (panelMode == Panel.SETTINGS && panel.mouseScrolled(mx, my, sy)) return true;
		HudModule m = hitModule(mx, my);
		VanillaElement e = m == null ? hitVanilla(mx, my) : null;
		float step = (float) sy * 0.05f;
		if (m != null) {
			int x0 = m.screenX(width, true), y0 = m.screenY(height, true);
			m.scale = Math.max(0.5f, Math.min(3f, Math.round((m.scale + step) * 20f) / 20f));
			m.setScreenPos(x0, y0, width, height, true);
			select(m, null);
		} else if (e != null) {
			e.scale = Math.max(0.5f, Math.min(2.5f, Math.round((e.scale + step) * 20f) / 20f));
			select(null, e);
		}
		return true;
	}

	@Override
	public boolean charTyped(CharacterEvent ev) {
		if (panel.charTyped(ev.codepointAsString())) return true;
		return super.charTyped(ev);
	}

	@Override
	public boolean keyPressed(KeyEvent ev) {
		if (panel.isTyping()) return panel.keyPressed(Keys.of(ev));
		int k = Keys.of(ev);
		if (k == 344) { // Right Shift: close everything
			minecraft.setScreen(null);
			return true;
		}
		int step = ev.hasShiftDown() ? 10 : 1;
		int ddx = k == 263 ? -step : k == 262 ? step : 0; // left / right
		int ddy = k == 265 ? -step : k == 264 ? step : 0; // up / down
		if (ddx != 0 || ddy != 0) {
			if (selModule != null) {
				int x = selModule.screenX(width, true) + ddx, y = selModule.screenY(height, true) + ddy;
				selModule.setScreenPos(x, y, width, height, true);
			} else if (selVanilla != null) {
				selVanilla.dx += ddx;
				selVanilla.dy += ddy;
				keepInView(selVanilla);
			}
			return true;
		}
		if (k == 261 || k == 259) { // delete / backspace removes the selection
			removeSelection();
			return true;
		}
		return super.keyPressed(ev);
	}

	/** Remove: takes the selected HUD off the screen (Modules turns it back on); vanilla parts are hidden/shown. */
	private void removeSelection() {
		if (selModule != null) {
			selModule.enabled = false;
			select(null, null);
			if (panelMode == Panel.SETTINGS) panelMode = Panel.NONE;
		} else if (selVanilla != null) selVanilla.visible = !selVanilla.visible;
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public void removed() {
		VantaConfig.get().save();
	}
}
