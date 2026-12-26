package com.vantaclient.screen;

import com.vantaclient.hud.Crosshair;
import com.vantaclient.hud.Setting;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * The Crosshair page of the Vanta menu. "Choose": ready-made ones and sliders. "Draw": a grid to draw on.
 * Changing anything puts your crosshair in the game; "Reset to original" brings back the one from before the first
 * change (for most players Minecraft's own, which also has its own button under "Choose").
 */
final class CrosshairPage {
	private static final Identifier ORIGINAL = Identifier.withDefaultNamespace("hud/crosshair");
	private static final int GRID = Crosshair.GRID, FINE = Crosshair.FINE, TOP = 28, BAR = 20, GAP = 10;
	private static final String[] TOOLS = {"Pencil", "Eraser", "Undo", "Clear"}, TOOL_ICONS = {"pencil", "eraser", "undo", "trash"};
	private static final String[] SHAPES = java.util.Arrays.copyOf(Crosshair.SHAPES, Crosshair.DRAWN);

	private final SettingsPanel panel = new SettingsPanel();
	private final List<Setting<?>> choose = chooseSettings(), draw = drawSettings();
	private int x, y, w, h;
	private String note = "";
	private long noteAt;

	private boolean drawTab = Crosshair.look.shape == Crosshair.DRAWN;
	/** The shape "Choose" goes back to. */
	private int chosen = drawTab ? 0 : Crosshair.look.shape;
	private boolean more;

	private boolean eraser;
	private int brush; // 0 = one normal pixel, 1 = a quarter of one
	private int stroke = -1, lastX, lastY; // while the mouse is held on the grid: 1 = drawing, 0 = erasing
	private final ArrayDeque<boolean[]> undo = new ArrayDeque<>();

	/** What was in use before "Reset to original", until something else is changed. */
	private Crosshair.Look before;
	private boolean beforeOn;

	// ---------------- settings ----------------
	private List<Setting<?>> chooseSettings() {
		List<Setting<?>> l = new ArrayList<>();
		l.add(new Setting.Choice("shape", "Shape", SHAPES, () -> Math.min(Crosshair.look.shape, SHAPES.length - 1), v -> Crosshair.look.shape = v));
		size(l);
		l.add(new Setting.Num("length", "Length", 1, 30, 1, "", () -> (float) Crosshair.look.length, v -> Crosshair.look.length = Math.round(v)).when(this::lines));
		l.add(new Setting.Num("thick", "Thickness", 1, 10, 1, "", () -> (float) Crosshair.look.thickness, v -> Crosshair.look.thickness = Math.round(v)).when(this::lines));
		l.add(new Setting.Num("gap", "Gap", 0, 20, 1, "", () -> (float) Crosshair.look.gap, v -> Crosshair.look.gap = Math.round(v)).when(this::lines));
		l.add(new Setting.Bool("dot", "Dot in the middle", () -> Crosshair.look.dot, v -> Crosshair.look.dot = v).when(this::lines));
		l.add(new Setting.Num("dotSize", "Dot size", 1, 12, 1, "", () -> (float) Crosshair.look.dotSize, v -> Crosshair.look.dotSize = Math.round(v)).when(this::hasDot));
		colour(l);
		l.add(new Setting.Action("more", "More options", () -> more = true).when(() -> !more));
		l.add(new Setting.Header("More options").when(() -> more));
		l.add(new Setting.Num("rot", "Rotate", 0, 90, 5, "°", () -> (float) Crosshair.look.rotation, v -> Crosshair.look.rotation = Math.round(v)).when(() -> more && lines() && Crosshair.look.shape != 2));
		l.add(new Setting.Bool("roundDot", "Round dot", () -> Crosshair.look.roundDot, v -> Crosshair.look.roundDot = v).when(() -> more && hasDot()));
		extras(l, () -> more);
		l.add(new Setting.Choice("motion", "Gets wider", new String[]{"Never", "Moving", "Attacking"}, () -> Crosshair.look.motion, v -> Crosshair.look.motion = v).when(() -> more && lines()));
		share(l, () -> more);
		l.add(new Setting.Action("less", "Fewer options", () -> more = false).when(() -> more));
		return l;
	}

	private List<Setting<?>> drawSettings() {
		List<Setting<?>> l = new ArrayList<>();
		l.add(new Setting.Choice("brush", "Draw with", new String[]{"1 pixel", "1/4 pixel"}, () -> brush, v -> brush = v));
		size(l);
		colour(l);
		extras(l, () -> true);
		share(l, () -> true);
		return l;
	}

	private void size(List<Setting<?>> l) {
		l.add(new Setting.Num("size", "Pixel size", 1, 12, 1, " px", () -> (float) Crosshair.look.pixel(), v -> Crosshair.look.px = Math.round(v)));
	}

	private void colour(List<Setting<?>> l) {
		l.add(new Setting.Choice("mode", "Colour", Crosshair.COLOURS, () -> Crosshair.look.colorMode, v -> {
			Crosshair.look.colorMode = v;
			// a dark outline around black (or a light one around white) would blur into it
			if (v == Crosshair.BLACK && Crosshair.look.outlineColor == 0xB0000000) Crosshair.look.outlineColor = 0xB0FFFFFF;
			else if (v != Crosshair.BLACK && Crosshair.look.outlineColor == 0xB0FFFFFF) Crosshair.look.outlineColor = 0xB0000000;
		}));
		l.add(new Setting.Color("color", "Own colour", () -> Crosshair.look.color, v -> Crosshair.look.color = v).when(() -> Crosshair.look.colorMode == Crosshair.OWN));
	}

	private void extras(List<Setting<?>> l, java.util.function.BooleanSupplier on) {
		l.add(new Setting.Num("outline", "Outline", 0, 4, 1, "", () -> (float) Crosshair.look.outline, v -> Crosshair.look.outline = Math.round(v)).when(on));
		l.add(new Setting.Color("outlineColor", "Outline colour", () -> Crosshair.look.outlineColor, v -> Crosshair.look.outlineColor = v).when(() -> on.getAsBoolean() && Crosshair.look.outline > 0));
		l.add(new Setting.Bool("target", "Colour on targets", () -> Crosshair.look.target, v -> Crosshair.look.target = v).when(on));
		l.add(new Setting.Color("targetColor", "Target colour", () -> Crosshair.look.targetColor, v -> Crosshair.look.targetColor = v).when(() -> on.getAsBoolean() && Crosshair.look.target));
	}

	private void share(List<Setting<?>> l, java.util.function.BooleanSupplier on) {
		l.add(new Setting.Header("Share with friends").when(on));
		l.add(new Setting.Action("copy", "Copy my code", () -> { Minecraft.getInstance().keyboardHandler.setClipboard(Crosshair.code()); say("Code copied"); }).when(on));
		l.add(new Setting.Action("paste", "Paste a code", this::paste).when(on));
	}

	private boolean lines() { return Crosshair.look.shape < 5; }
	private boolean hasDot() { return Crosshair.look.shape == 5 || lines() && Crosshair.look.dot; }

	private void paste() {
		boolean[] mine = Crosshair.look.pixels.clone();
		Crosshair.keepOriginal();
		if (!Crosshair.fromCode(Minecraft.getInstance().keyboardHandler.getClipboard())) { say("No code copied"); return; }
		before = null;
		drawTab = Crosshair.look.shape == Crosshair.DRAWN;
		if (drawTab) remember(mine); // your own drawing is one "Undo" away
		else { Crosshair.look.pixels = mine; chosen = Crosshair.look.shape; }
		say("Crosshair added");
	}

	// ---------------- what is in use ----------------
	private void say(String s) { note = s; noteAt = System.currentTimeMillis(); }

	private String status(String otherwise) { return System.currentTimeMillis() - noteAt < 2500 ? note : otherwise; }

	private void show(boolean drawing) {
		if (drawing == drawTab) return;
		drawTab = drawing;
		if (!drawing) Crosshair.look.shape = chosen;
		else {
			chosen = Crosshair.look.shape;
			if (Crosshair.look.hasDrawing()) Crosshair.look.shape = Crosshair.DRAWN; // an empty sheet is only used once something is on it
		}
	}

	private void reset() {
		if (before != null) {
			Crosshair.look = before;
			Crosshair.enabled = beforeOn;
			before = null;
		} else {
			if (Crosshair.isOriginal()) return;
			before = Crosshair.look;
			beforeOn = Crosshair.enabled;
			Crosshair.toOriginal();
		}
		drawTab = Crosshair.look.shape == Crosshair.DRAWN;
		if (!drawTab) chosen = Crosshair.look.shape;
	}

	/** Minecraft's own one again; the settings of yours stay for the next time. */
	private void minecrafts() {
		Crosshair.keepOriginal();
		before = null;
		Crosshair.enabled = false;
	}

	/** Something was changed: from now on it is used in the game. */
	private void use() {
		before = null;
		if (!drawTab || Crosshair.look.shape == Crosshair.DRAWN) Crosshair.enabled = true;
	}

	private void remember(boolean[] pixels) {
		undo.push(pixels.clone());
		if (undo.size() > 60) undo.removeLast();
	}

	/** After every change of the drawing. An empty one is never used: there would be no crosshair at all. */
	private void drawingChanged() {
		if (Crosshair.look.hasDrawing()) {
			Crosshair.look.shape = Crosshair.DRAWN;
			use();
		} else {
			Crosshair.look.shape = chosen;
			before = null;
		}
	}

	private void preset(int i) {
		if (i == Crosshair.PRESETS.size()) { minecrafts(); return; }
		Crosshair.keepOriginal();
		var p = Crosshair.PRESETS.get(i).look();
		if (drawTab) {
			remember(Crosshair.look.pixels);
			Crosshair.look.pixels = Crosshair.toPixels(p);
			drawingChanged();
		} else {
			Crosshair.look.shapeOf(p); // colour, size and outline stay as they are
			use();
		}
	}

	// ---------------- layout ----------------
	/** Under "Draw" the board takes the whole height on the right; everything else is beside it. */
	private int cell() { return Math.max(6, Math.min(w - GAP - 116 - 6, h - 6) / GRID / 2 * 2); } // even, so its quarters are equal
	private int board() { return cell() * GRID + 6; }
	private int gridX() { return x + w - board() + 3; }
	private int gridY() { return y + 3; }
	private int besideW() { return w - board() - GAP; }

	private int tabW() { return Math.min(74, (besideW() - 4) / 2); } // the same in both tabs, so they stay where they are
	private int[] resetBox() {
		if (drawTab) return new int[]{x, y + h - 18, besideW(), 18};
		int rw = Math.min(Ui.width("Reset to original") + 27, w - 2 * tabW() - 10);
		return new int[]{x + w - rw, y, rw, BAR};
	}

	private int leftW() { return Math.max(96, Math.min(176, (int) (w * 0.4f))); }
	private int boxH() { return Math.max(50, Math.min(128, h - TOP - 2 * (chooseTile() + 4) - 22)); }
	private int chooseTile() { return (leftW() - 12) / 5; }

	private int previewH() { return h < 200 ? 0 : Math.min(64, h / 5); }
	/** Pencil, Eraser, Undo, Clear. */
	private int[] tool(int i) {
		int tw = (besideW() - 12) / 4;
		return new int[]{x + i * (tw + 4), y + TOP + (previewH() > 0 ? previewH() + 6 : 0), tw, 20};
	}

	/** The ready-made ones; under "Choose" Minecraft's own is one of them. */
	private int tiles() { return Crosshair.PRESETS.size() + (drawTab ? 0 : 1); }

	private int[] tile(int i) {
		if (drawTab) {
			int row = (besideW() - 21) / 8 >= 15 ? 8 : 4, s = Math.min(22, (besideW() - (row - 1) * 3) / row);
			return new int[]{x + i % row * (s + 3), tool(0)[1] + 26 + i / row * (s + 3), s};
		}
		int s = chooseTile();
		int n = i == Crosshair.PRESETS.size() ? 0 : i + 1; // Minecraft's comes first
		return new int[]{x + n % 5 * (s + 3), y + TOP + boxH() + 6 + n / 5 * (s + 3), s};
	}

	// ---------------- drawing the page ----------------
	void render(GuiGraphics g, int mx, int my, int x, int y, int w, int h) {
		this.x = x; this.y = y; this.w = w; this.h = h;
		float gui = (float) Minecraft.getInstance().getWindow().getGuiScale();

		tab(g, x, "crosshair", "Choose", !drawTab, mx, my);
		tab(g, x + tabW() + 4, "pencil", "Draw", drawTab, mx, my);
		int[] rb = resetBox();
		String label = before != null ? "Undo reset" : !Crosshair.isOriginal() ? "Reset to original" : "Original in use";
		if (before != null || !Crosshair.isOriginal()) Ui.iconButton(g, rb[0], rb[1], rb[2], rb[3], "rotate-ccw", SettingsPanel.fit(label, rb[2] - 25), false, Ui.inside(mx, my, rb[0], rb[1], rb[2], rb[3]));
		else Ui.textCentered(g, SettingsPanel.fit(label, rb[2] - 6), rb[0] + rb[2] / 2, rb[1] + (rb[3] - 8) / 2, Ui.MUTED, false);

		int top = y + TOP;
		if (drawTab) {
			renderGrid(g, mx, my);
			if (previewH() > 0) preview(g, x, top, besideW(), previewH(), gui, false);
			for (int i = 0; i < 4; i++) {
				int[] t = tool(i);
				boolean hover = Ui.inside(mx, my, t[0], t[1], t[2], t[3]), on = i == 0 && !eraser || i == 1 && eraser;
				Ui.button(g, t[0], t[1], t[2], t[3], "", false, hover);
				if (on) {
					Ui.round(g, t[0], t[1], t[2], t[3], 5, Ui.alpha(Ui.accent(), 0x2A));
					Ui.outline(g, t[0], t[1], t[2], t[3], 5, Ui.accent());
				}
				Ui.icon(g, TOOL_ICONS[i], t[0] + (t[2] - 11) / 2, t[1] + 5, 11, on ? Ui.accent() : i == 2 && undo.isEmpty() || i == 3 && !Crosshair.look.hasDrawing() ? Ui.MUTED : Ui.TEXT);
				if (hover) say(TOOLS[i]);
			}
		} else preview(g, x, top, leftW(), boxH(), gui, true);

		for (int i = 0; i < tiles(); i++) {
			boolean own = i < Crosshair.PRESETS.size();
			var p = own ? Crosshair.PRESETS.get(i) : null;
			int[] t = tile(i);
			boolean hv = Ui.inside(mx, my, t[0], t[1], t[2], t[2]), on = !drawTab && (own ? Crosshair.active() && Crosshair.look.sameShape(p.look()) : !Crosshair.active());
			Ui.round(g, t[0], t[1], t[2], t[2], 4, on ? Ui.mix(0xFF1A1A20, Ui.accent(), 0.2f) : hv ? 0xFF2E2E38 : 0xFF1A1A20);
			Ui.outline(g, t[0], t[1], t[2], t[2], 4, on || hv ? Ui.accent() : 0xFF26262E);
			float px = Math.max(1, Math.round(t[2] * gui / 34)) / gui;
			if (!own) g.blitSprite(RenderPipelines.GUI_TEXTURED, ORIGINAL, t[0] + (t[2] - 15) / 2, t[1] + (t[2] - 15) / 2, 15, 15);
			else Crosshair.draw(g, p.look(), Math.round((t[0] + t[2] / 2f) * gui) / gui, Math.round((t[1] + t[2] / 2f) * gui) / gui, px, 0, 0xFFFFFFFF, false);
			if (hv) say(!own ? "Minecraft's own" : drawTab ? "Start from: " + p.name() : p.name());
		}
		int[] last = tile(7);
		int ty = last[1] + last[2] + (drawTab ? 5 : 6), tw = drawTab ? besideW() : leftW();
		if (ty + 9 <= y + h) Ui.text(g, SettingsPanel.fit(status(drawTab ? Crosshair.look.hasDrawing() ? "Right click erases" : "Click or drag to draw" : Crosshair.active() ? "In game: yours" : "In game: Minecraft's"), tw), x, ty, Ui.MUTED);

		panel.set(drawTab ? draw : choose, () -> {});
		if (drawTab) panel.bounds(x - 4, ty + 11, tw + 8, y + h - 22 - ty - 11);
		else panel.bounds(x + leftW() + 6, top - 2, w - leftW() - 2, h - TOP + 2);
		panel.render(g, mx, my);
	}

	private void tab(GuiGraphics g, int tx, String icon, String label, boolean on, int mx, int my) {
		int tw = tabW();
		boolean hover = Ui.inside(mx, my, tx, y, tw, BAR);
		if (on || hover) Ui.round(g, tx, y, tw, BAR, 6, on ? Ui.alpha(Ui.accent(), 0x2A) : 0x12FFFFFF);
		int s = Ui.width(label) + 14, sx = tx + (tw - s) / 2;
		Ui.icon(g, icon, sx, y + 5, 10, on ? Ui.accent() : Ui.MUTED);
		Ui.text(g, label, sx + 14, y + 6, on ? Ui.TEXT : Ui.TEXT_2);
	}

	/** What the game shows now, over a bright and a dark half, so you can tell whether it stands out everywhere. */
	private void preview(GuiGraphics g, int bx, int by, int bw, int bh, float gui, boolean big) {
		Ui.round(g, bx, by, bw, bh, 8, 0xFF141418);
		g.enableScissor(bx + 1, by + 1, bx + bw - 1, by + bh - 1);
		g.fillGradient(bx + 2, by + 2, bx + bw / 2, by + bh - 2, 0xFF87B4E8, 0xFF6E9E56);
		g.fillGradient(bx + bw / 2, by + 2, bx + bw - 2, by + bh - 2, 0xFF10131F, 0xFF1C2A1A);
		int zoom = big ? 3 : 1; // the real size on the left; on the right the same, or three times bigger
		float ax = bx + bw / 4f, zx = bx + bw * 0.74f, cy = by + bh / 2f;
		if (Crosshair.active()) {
			var l = Crosshair.look;
			int col = l.now();
			Crosshair.draw(g, l, Math.round(ax * gui) / gui, Math.round(cy * gui) / gui, l.unit(), 0, col, l.inverted());
			Crosshair.draw(g, l, Math.round(zx * gui) / gui, Math.round(cy * gui) / gui, zoom * l.unit(), 0, col, l.inverted());
		} else {
			g.blitSprite(RenderPipelines.GUI_TEXTURED, ORIGINAL, Math.round(ax - 7.5f), Math.round(cy - 7.5f), 15, 15);
			g.blitSprite(RenderPipelines.GUI_TEXTURED, ORIGINAL, Math.round(zx - 7.5f * zoom), Math.round(cy - 7.5f * zoom), 15 * zoom, 15 * zoom);
		}
		g.disableScissor();
		Ui.outline(g, bx, by, bw, bh, 8, 0xFF2A2A32);
	}

	private void renderGrid(GuiGraphics g, int mx, int my) {
		int c = cell(), gx = gridX(), gy = gridY(), s = board();
		Ui.round(g, gx - 3, y, s, s, 6, 0xFF141418);
		int col = Crosshair.look.now() | 0xFF000000;
		if (Crosshair.look.colorMode == Crosshair.BLACK) col = 0xFF000000;
		int q = c / 2, bs = brushSize(), hx = Math.floorDiv(mx - gx, bs), hy = Math.floorDiv(my - gy, bs);
		boolean over = Ui.inside(mx, my, gx, gy, c * GRID, c * GRID), fine = brush == 1;
		boolean light = Crosshair.look.colorMode == Crosshair.BLACK; // black pixels need a light sheet
		for (int i = 0; i < GRID * GRID; i++) {
			int px = i % GRID, py = i / GRID, cx = gx + px * c, cy = gy + py * c, set = Crosshair.quarters(Crosshair.look.pixels, i);
			boolean mid = px == GRID / 2 || py == GRID / 2;
			int back = light ? mid ? 0xFFB9B9C4 : 0xFFCFCFD8 : mid ? 0xFF2F2F3A : 0xFF202027;
			boolean here = over && (fine ? hx / 2 == px && hy / 2 == py : hx == px && hy == py);
			if (!fine && (set == 0 || set == 15)) {
				int fill = set == 15 ? col : back;
				g.fill(cx, cy, cx + c - 1, cy + c - 1, here ? hovered(fill) : fill);
				continue;
			}
			for (int k = 0; k < 4; k++) {
				int kx = k & 1, ky = k >> 1, fill = (set >> k & 1) != 0 ? col : back;
				if (here && (!fine || hx % 2 == kx && hy % 2 == ky)) fill = hovered(fill);
				// with the small pencil you see the quarters; otherwise they join
				g.fill(cx + kx * q, cy + ky * q, cx + kx * q + (fine || kx == 1 ? q - 1 : q), cy + ky * q + (fine || ky == 1 ? q - 1 : q), fill);
			}
		}
		Ui.outline(g, gx - 3, y, s, s, 6, 0xFF2A2A32);
	}

	private int hovered(int fill) { return Ui.mix(fill, eraser ? 0xFFF87171 : Ui.accent(), 0.45f); }
	/** How wide what you draw with is on the board. */
	private int brushSize() { return brush == 1 ? cell() / 2 : cell(); }

	// ---------------- input ----------------
	private void paint(int bx, int by) {
		int n = brush == 1 ? 1 : 2;
		for (int i = 0; i < n * n; i++) {
			int px = bx * n + i % n, py = by * n + i / n;
			if (px >= 0 && py >= 0 && px < FINE && py < FINE) Crosshair.look.pixels[py * FINE + px] = stroke == 1;
		}
	}

	/** Every square between the last mouse position and this one, so quick strokes have no holes. */
	private void strokeTo(int hx, int hy) {
		int n = Math.max(1, Math.max(Math.abs(hx - lastX), Math.abs(hy - lastY)));
		for (int i = 0; i <= n; i++) {
			int px = Math.round(lastX + (hx - lastX) * i / (float) n), py = Math.round(lastY + (hy - lastY) * i / (float) n);
			paint(px, py);
		}
		lastX = hx;
		lastY = hy;
		drawingChanged();
	}

	boolean clicked(double mx, double my, int button) {
		if (Ui.inside(mx, my, x, y, tabW(), BAR)) { show(false); return true; }
		if (Ui.inside(mx, my, x + tabW() + 4, y, tabW(), BAR)) { show(true); return true; }
		int[] rb = resetBox();
		if (Ui.inside(mx, my, rb[0], rb[1], rb[2], rb[3])) { reset(); return true; }
		for (int i = 0; i < tiles(); i++) {
			int[] t = tile(i);
			if (Ui.inside(mx, my, t[0], t[1], t[2], t[2])) { preset(i); return true; }
		}
		if (drawTab) {
			int c = cell();
			if (Ui.inside(mx, my, gridX(), gridY(), c * GRID, c * GRID)) {
				Crosshair.keepOriginal();
				remember(Crosshair.look.pixels);
				stroke = eraser || button == 1 ? 0 : 1;
				lastX = (int) ((mx - gridX()) / brushSize());
				lastY = (int) ((my - gridY()) / brushSize());
				strokeTo(lastX, lastY);
				return true;
			}
			for (int i = 0; i < 4; i++) {
				int[] t = tool(i);
				if (!Ui.inside(mx, my, t[0], t[1], t[2], t[3])) continue;
				if (i > 1) Crosshair.keepOriginal();
				if (i < 2) eraser = i == 1;
				else if (i == 2 && !undo.isEmpty()) { Crosshair.look.pixels = undo.pop(); drawingChanged(); }
				else if (i == 3 && Crosshair.look.hasDrawing()) {
					remember(Crosshair.look.pixels);
					Crosshair.look.pixels = new boolean[FINE * FINE];
					drawingChanged();
				}
				return true;
			}
		}
		return changes(() -> panel.mouseClicked(mx, my, button));
	}

	/** Runs an input; when it changed the crosshair, that one is used. */
	private boolean changes(java.util.function.BooleanSupplier input) {
		Crosshair.Look was = Crosshair.look;
		String code = Crosshair.code();
		Crosshair.keepOriginal();
		boolean used = input.getAsBoolean();
		if (Crosshair.look == was && !Crosshair.code().equals(code)) {
			if (!drawTab) chosen = Crosshair.look.shape;
			use();
		}
		return used;
	}

	boolean dragged(double mx, double my) {
		if (stroke >= 0) {
			strokeTo((int) Math.floor((mx - gridX()) / brushSize()), (int) Math.floor((my - gridY()) / brushSize()));
			return true;
		}
		return changes(() -> panel.mouseDragged(mx, my));
	}

	boolean released() {
		stroke = -1;
		return panel.mouseReleased();
	}

	boolean scrolled(double mx, double my, double amount) { return panel.mouseScrolled(mx, my, amount); }

	/** Where to click for something (for the developer test): choose, draw, reset, tile, grid, pencil, eraser, undo, clear. */
	int[] at(String what, int a, int b) {
		return switch (what) {
			case "choose" -> new int[]{x + 10, y + 10};
			case "draw" -> new int[]{x + tabW() + 14, y + 10};
			case "reset" -> new int[]{resetBox()[0] + resetBox()[2] / 2, resetBox()[1] + 9};
			case "tile" -> new int[]{tile(a)[0] + 4, tile(a)[1] + 4};
			case "brush" -> { brush = a; yield new int[]{0, 0}; }
			case "fine" -> new int[]{gridX() + a * cell() / 2 + 1, gridY() + b * cell() / 2 + 1};
			case "grid" -> new int[]{gridX() + a * cell() + cell() / 2, gridY() + b * cell() + cell() / 2};
			default -> {
				int[] t = tool(List.of("pencil", "eraser", "undo", "clear").indexOf(what));
				yield new int[]{t[0] + 5, t[1] + 5};
			}
		};
	}
}
