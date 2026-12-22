package com.vantaclient.screen;

import com.vantaclient.hud.Crosshair;
import com.vantaclient.hud.Setting;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;

import java.util.ArrayList;
import java.util.List;

/** The Crosshair page of the Vanta menu: a live preview (or a grid to draw on), ready-made ones, and every setting. */
final class CrosshairPage {
	private final SettingsPanel panel = new SettingsPanel();
	private List<Setting<?>> settings;
	private int x, y, w, h;
	private String note = "";
	private long noteAt;
	private int drawing = -1; // while the mouse is held on the grid: 1 = adding, 0 = removing

	private int leftW() { return Math.min(168, (int) (w * 0.42f)); }
	private int boxH() { return Math.min(128, h - 62); }
	private boolean drawn() { return Crosshair.look.shape == Crosshair.DRAWN; }
	private int cell() { return Math.max(4, Math.min(boxH() - 6, leftW() - 6) / Crosshair.GRID); }
	private int gridX() { return x + (leftW() - cell() * Crosshair.GRID) / 2; }
	private int gridY() { return y + (boxH() - cell() * Crosshair.GRID) / 2; }

	private void say(String s) { note = s; noteAt = System.currentTimeMillis(); }

	private List<Setting<?>> build() {
		List<Setting<?>> l = new ArrayList<>();
		l.add(new Setting.Bool("on", "Use my own crosshair", () -> Crosshair.enabled, v -> Crosshair.enabled = v));
		l.add(new Setting.Header("Shape"));
		l.add(new Setting.Choice("shape", "Shape", Crosshair.SHAPES, () -> Crosshair.look.shape, v -> Crosshair.look.shape = v));
		l.add(new Setting.Num("size", "Pixel size", 1, 5, 1, "x", () -> (float) Crosshair.look.size, v -> Crosshair.look.size = Math.round(v)));
		l.add(new Setting.Num("length", "Length", 1, 30, 1, "", () -> (float) Crosshair.look.length, v -> Crosshair.look.length = Math.round(v)).when(() -> Crosshair.look.shape < 5));
		l.add(new Setting.Num("thick", "Thickness", 1, 10, 1, "", () -> (float) Crosshair.look.thickness, v -> Crosshair.look.thickness = Math.round(v)).when(() -> Crosshair.look.shape < 5));
		l.add(new Setting.Num("gap", "Gap", 0, 20, 1, "", () -> (float) Crosshair.look.gap, v -> Crosshair.look.gap = Math.round(v)).when(() -> Crosshair.look.shape < 5));
		l.add(new Setting.Num("rot", "Turn", 0, 90, 5, "°", () -> (float) Crosshair.look.rotation, v -> Crosshair.look.rotation = Math.round(v)).when(() -> Crosshair.look.shape < 5 && Crosshair.look.shape != 2));
		l.add(new Setting.Bool("dot", "Dot in the middle", () -> Crosshair.look.dot, v -> Crosshair.look.dot = v).when(() -> Crosshair.look.shape < 5));
		l.add(new Setting.Num("dotSize", "Dot size", 1, 12, 1, "", () -> (float) Crosshair.look.dotSize, v -> Crosshair.look.dotSize = Math.round(v)).when(this::hasDot));
		l.add(new Setting.Bool("roundDot", "Round dot", () -> Crosshair.look.roundDot, v -> Crosshair.look.roundDot = v).when(this::hasDot));
		l.add(new Setting.Header("Colour"));
		l.add(new Setting.Choice("mode", "Colour", Crosshair.COLOURS, () -> Crosshair.look.colorMode, v -> {
			Crosshair.look.colorMode = v;
			// a dark outline around black (or a light one around white) would blur into it
			if (v == Crosshair.BLACK && Crosshair.look.outlineColor == 0xB0000000) Crosshair.look.outlineColor = 0xB0FFFFFF;
			else if (v != Crosshair.BLACK && Crosshair.look.outlineColor == 0xB0FFFFFF) Crosshair.look.outlineColor = 0xB0000000;
		}));
		l.add(new Setting.Color("color", "Own colour", () -> Crosshair.look.color, v -> Crosshair.look.color = v).when(() -> Crosshair.look.colorMode == Crosshair.OWN));
		l.add(new Setting.Bool("target", "Change colour on players and mobs", () -> Crosshair.look.target, v -> Crosshair.look.target = v));
		l.add(new Setting.Color("targetColor", "Colour on a target", () -> Crosshair.look.targetColor, v -> Crosshair.look.targetColor = v).when(() -> Crosshair.look.target));
		l.add(new Setting.Num("outline", "Outline", 0, 4, 1, "", () -> (float) Crosshair.look.outline, v -> Crosshair.look.outline = Math.round(v)));
		l.add(new Setting.Color("outlineColor", "Outline colour", () -> Crosshair.look.outlineColor, v -> Crosshair.look.outlineColor = v).when(() -> Crosshair.look.outline > 0));
		l.add(new Setting.Header("Movement"));
		l.add(new Setting.Choice("motion", "Opens up", new String[]{"Never", "While you move", "Until your hit is charged"}, () -> Crosshair.look.motion, v -> Crosshair.look.motion = v).when(() -> Crosshair.look.shape < 5));
		return l;
	}

	private boolean hasDot() { return Crosshair.look.shape == 5 || Crosshair.look.shape < 5 && Crosshair.look.dot; }

	void render(GuiGraphics g, int mx, int my, int x, int y, int w, int h) {
		this.x = x; this.y = y; this.w = w; this.h = h;
		if (settings == null) settings = build();
		int lw = leftW(), bh = boxH();
		float gui = (float) Minecraft.getInstance().getWindow().getGuiScale();

		// preview over a bright and a dark half, so you can tell whether it stands out everywhere
		Ui.round(g, x, y, lw, bh, 8, 0xFF141418);
		if (drawn()) {
			int c = cell(), gx = gridX(), gy = gridY();
			for (int i = 0; i < Crosshair.GRID * Crosshair.GRID; i++) {
				int cx = gx + i % Crosshair.GRID * c, cy = gy + i / Crosshair.GRID * c;
				boolean on = Crosshair.look.pixels[i], mid = i % Crosshair.GRID == 7 || i / Crosshair.GRID == 7;
				boolean hv = Ui.inside(mx, my, cx, cy, c, c);
				g.fill(cx, cy, cx + c - 1, cy + c - 1, on ? Crosshair.look.now() | 0xFF000000 : hv ? 0xFF4A4A56 : mid ? 0xFF2B2B34 : 0xFF202027);
			}
		} else {
			g.enableScissor(x + 1, y + 1, x + lw - 1, y + bh - 1);
			g.fillGradient(x + 2, y + 2, x + lw / 2, y + bh - 2, 0xFF87B4E8, 0xFF6E9E56);
			g.fillGradient(x + lw / 2, y + 2, x + lw - 2, y + bh - 2, 0xFF10131F, 0xFF1C2A1A);
			var l = Crosshair.look;
			int col = l.now();
			// the real size on the left, three times bigger on the right
			Crosshair.draw(g, l, Math.round((x + lw / 4f) * gui) / gui, Math.round((y + bh / 2f) * gui) / gui, l.size / gui, 0, col, l.inverted());
			Crosshair.draw(g, l, Math.round((x + lw * 0.73f) * gui) / gui, Math.round((y + bh / 2f) * gui) / gui, 3 * l.size / gui, 0, col, l.inverted());
			g.disableScissor();
		}
		Ui.outline(g, x, y, lw, bh, 8, 0xFF2A2A32);

		// ready-made ones
		int py = y + bh + 6, cols = 8, gap = 3, pw = (lw - gap * (cols - 1)) / cols;
		for (int i = 0; i < Crosshair.PRESETS.size(); i++) {
			var p = Crosshair.PRESETS.get(i);
			int bx = x + i * (pw + gap);
			boolean hv = Ui.inside(mx, my, bx, py, pw, pw);
			Ui.round(g, bx, py, pw, pw, 4, hv ? 0xFF2E2E38 : 0xFF1A1A20);
			Ui.outline(g, bx, py, pw, pw, 4, hv ? Ui.accent() : 0xFF26262E);
			Crosshair.draw(g, p.look(), Math.round((bx + pw / 2f) * gui) / gui, Math.round((py + pw / 2f) * gui) / gui, 1 / gui, 0, p.look().now(), false);
			if (hv) say(p.name());
		}
		int by = py + pw + 6, bw = (lw - 4) / 2;
		if (by + 18 <= y + h) {
			Ui.button(g, x, by, bw, 18, drawn() ? "Clear" : "Copy code", false, Ui.inside(mx, my, x, by, bw, 18));
			Ui.button(g, x + bw + 4, by, bw, 18, drawn() ? "Copy code" : "Paste code", false, Ui.inside(mx, my, x + bw + 4, by, bw, 18));
			String s = System.currentTimeMillis() - noteAt < 2500 ? note : drawn() ? "Click or drag to draw. Right-click removes." : "Real size, and 3x bigger.";
			if (by + 34 <= y + h) Ui.text(g, Ui.clip(s, lw), x, by + 25, Ui.MUTED);
		}

		panel.set(settings, () -> {});
		panel.bounds(x + lw + 10, y - 2, w - lw - 6, h + 2);
		panel.render(g, mx, my);
	}

	private boolean paint(double mx, double my) {
		int c = cell(), gx = (int) Math.floor((mx - gridX()) / c), gy = (int) Math.floor((my - gridY()) / c);
		if (gx < 0 || gy < 0 || gx >= Crosshair.GRID || gy >= Crosshair.GRID) return false;
		Crosshair.look.pixels[gy * Crosshair.GRID + gx] = drawing == 1;
		return true;
	}

	boolean clicked(double mx, double my, int button) {
		int lw = leftW(), bh = boxH();
		if (drawn() && Ui.inside(mx, my, x, y, lw, bh)) {
			int c = cell(), gx = (int) Math.floor((mx - gridX()) / c), gy = (int) Math.floor((my - gridY()) / c);
			if (gx < 0 || gy < 0 || gx >= Crosshair.GRID || gy >= Crosshair.GRID) return true;
			drawing = button == 1 || Crosshair.look.pixels[gy * Crosshair.GRID + gx] ? 0 : 1;
			Crosshair.enabled = true;
			return paint(mx, my);
		}
		int py = y + bh + 6, gap = 3, pw = (lw - gap * 7) / 8;
		for (int i = 0; i < Crosshair.PRESETS.size(); i++) {
			if (!Ui.inside(mx, my, x + i * (pw + gap), py, pw, pw)) continue;
			Crosshair.look = Crosshair.PRESETS.get(i).look().copy();
			Crosshair.enabled = true;
			return true;
		}
		int by = py + pw + 6, bw = (lw - 4) / 2;
		boolean one = Ui.inside(mx, my, x, by, bw, 18), two = Ui.inside(mx, my, x + bw + 4, by, bw, 18);
		var keys = Minecraft.getInstance().keyboardHandler;
		if (one && drawn()) java.util.Arrays.fill(Crosshair.look.pixels, false);
		else if (one || two && drawn()) { keys.setClipboard(Crosshair.code()); say("Copied. Send it to a friend."); }
		else if (two) say(Crosshair.fromCode(keys.getClipboard()) ? "Crosshair added." : "No crosshair code copied.");
		else return panel.mouseClicked(mx, my, button);
		return true;
	}

	boolean dragged(double mx, double my) {
		if (drawing >= 0) { paint(mx, my); return true; }
		return panel.mouseDragged(mx, my);
	}

	boolean released() {
		drawing = -1;
		return panel.mouseReleased();
	}

	boolean scrolled(double mx, double my, double amount) { return panel.mouseScrolled(mx, my, amount); }
}
