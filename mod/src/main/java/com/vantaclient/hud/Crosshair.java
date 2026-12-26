package com.vantaclient.hud;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.world.entity.LivingEntity;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

/**
 * Your own crosshair, drawn in real screen pixels (not Minecraft's bigger GUI pixels), so it is
 * sharp at every GUI scale. The shape is worked out once as rows of pixels and reused until a
 * setting changes. Lengths count in halves of a "normal" pixel: one square of Minecraft's own
 * crosshair, which is also one square of the drawing board, so drawn and ready-made ones fit together.
 * It replaces the picture Minecraft draws, so everything else (hidden in third
 * person, the attack indicator, F3) stays as it was.
 */
public final class Crosshair {
	private Crosshair() {}

	public static final String[] SHAPES = {"Cross", "T", "Circle", "Square", "Arrow", "Dot only", "Draw your own"};
	public static final int DRAWN = 6;
	/** The drawing board: normal pixels per side, and quarter pixels (four of them are one normal pixel). */
	public static final int GRID = 15, FINE = 2 * GRID;

	public static final String[] COLOURS = {"White", "Black", "Inverted", "Own colour", "Rainbow"};
	public static final int WHITE = 0, BLACK = 1, INVERTED = 2, OWN = 3, RAINBOW = 4;

	/** Everything about how one crosshair looks. */
	public static final class Look {
		public int shape, length = 6, thickness = 2, gap = 3, rotation;
		/** Screen pixels one normal pixel is wide; 0 = as wide as in Minecraft's own crosshair, at every GUI scale. */
		public int px;
		public boolean dot, roundDot;
		public int dotSize = 2;
		public int outline = 0, outlineColor = 0xB0000000;
		public int color = 0xFFFFFFFF;
		/** Index into COLOURS. */
		public int colorMode;
		public boolean target;
		public int targetColor = 0xFFFF5555;
		public int motion; // 0 still, 1 opens while moving, 2 opens until the next hit is charged
		public boolean[] pixels = new boolean[FINE * FINE];

		public int pixel() { return px > 0 ? px : Math.max(1, Math.min(12, (int) Minecraft.getInstance().getWindow().getGuiScale())); }
		/** Half a normal pixel, in GUI units: the `px` for {@link Crosshair#draw}. */
		public float unit() { return pixel() / 2f / (float) Minecraft.getInstance().getWindow().getGuiScale(); }

		/** The colour to draw with right now (inverted ones have none of their own). */
		public int now() {
			return switch (colorMode) {
				case BLACK -> 0xFF000000;
				case OWN -> color;
				case RAINBOW -> Ui.hsv((System.currentTimeMillis() % 4000) / 4000f, 0.75f, 1f, 255);
				default -> 0xFFFFFFFF;
			};
		}
		public boolean inverted() { return colorMode == INVERTED; }

		public boolean hasDrawing() {
			for (boolean p : pixels) if (p) return true;
			return false;
		}

		/** Takes over the shape of another one; colour, size, outline and the drawing stay. */
		public void shapeOf(Look o) {
			shape = o.shape; length = o.length; thickness = o.thickness; gap = o.gap; rotation = o.rotation;
			dot = o.dot; roundDot = o.roundDot; dotSize = o.dotSize;
		}

		public boolean sameShape(Look o) {
			return shape == o.shape && (shape == 5 || length == o.length && thickness == o.thickness && gap == o.gap && rotation == o.rotation && dot == o.dot)
					&& (!dot && shape != 5 || dotSize == o.dotSize && roundDot == o.roundDot);
		}

		private Rows[] cache = new Rows[16];
		private int cacheKey;

		private int key() {
			int k = 17;
			for (int v : new int[]{shape, length, thickness, gap, rotation, dot ? 1 : 0, roundDot ? 1 : 0, dotSize, outline}) k = k * 31 + v;
			return shape == DRAWN ? k * 31 + java.util.Arrays.hashCode(pixels) : k;
		}

		Rows rows(int extraGap) {
			int k = key();
			if (k != cacheKey) { cacheKey = k; cache = new Rows[16]; }
			int i = Math.max(0, Math.min(15, extraGap));
			if (cache[i] == null) cache[i] = trace(this, i);
			return cache[i];
		}

		public Look copy() {
			Look l = new Look();
			read(l, write(this));
			return l;
		}
	}

	/** Pixel rows as x, y, width triples around the centre. */
	record Rows(int[] fill, int[] edge) {}

	public static boolean enabled;
	public static Look look = new Look();

	/** What was in use before the first change on the crosshair page: a look, or nothing for Minecraft's own. */
	private static Look original;
	/** Whether that is known yet; from then on it stays the same. */
	private static boolean originalKept;

	/** Before a change: the first time, what is in use now is kept as the original. */
	public static void keepOriginal() {
		if (originalKept) return;
		original = active() ? look.copy() : null;
		originalKept = true;
	}

	public static boolean isOriginal() {
		if (!originalKept) return true;
		return original == null ? !active() : active() && write(look, false).equals(write(original, false));
	}

	/** Brings the original back. The drawing stays on its sheet unless the original has one of its own. */
	public static void toOriginal() {
		if (!originalKept) return;
		boolean[] drawing = look.pixels.clone();
		look = original == null ? new Look() : original.copy();
		if (look.shape != DRAWN) look.pixels = drawing;
		enabled = original != null;
	}

	/** The rows of a look without its outline (for the developer test). */
	public static int[] picture(Look l) { return l.rows(0).fill(); }

	/** For the developer test. */
	public static void forgetOriginal() { original = null; originalKept = false; }

	/** Whether yours is drawn instead of Minecraft's. An empty drawing is not: there would be no crosshair at all. */
	public static boolean active() { return enabled && (look.shape != DRAWN || look.hasDrawing()); }

	/** A ready-made one on the drawing board, exactly as it is. */
	public static boolean[] toPixels(Look l) {
		boolean[] p = new boolean[FINE * FINE];
		for (int i = 0; i < p.length; i++) p[i] = inside(l, i % FINE - GRID, i / FINE - GRID, l.gap);
		return p;
	}

	// ---------------- shape to pixels ----------------
	private static boolean inside(Look l, int px, int py, int gap) {
		if (l.shape == DRAWN) {
			int gx = px + GRID, gy = py + GRID; // the middle square of the board is around the centre
			return gx >= 0 && gy >= 0 && gx < FINE && gy < FINE && l.pixels[gy * FINE + gx];
		}
		int parity = l.shape == 5 ? l.dotSize : l.thickness;
		double s = (parity & 1) == 1 ? 0.5 : 0;
		double x = px + 0.5 - s, y = py + 0.5 - s;
		if (l.dot || l.shape == 5) {
			double r = l.dotSize / 2.0;
			if (l.roundDot ? x * x + y * y < r * r + 0.1 : Math.abs(x) < r && Math.abs(y) < r) return true;
		}
		if (l.shape == 5) return false;
		if (l.rotation != 0) {
			double a = Math.toRadians(-l.rotation), c = Math.cos(a), n = Math.sin(a), rx = x * c - y * n;
			y = x * n + y * c;
			x = rx;
		}
		double t = l.thickness / 2.0, g = gap, end = gap + l.length, ax = Math.abs(x), ay = Math.abs(y);
		return switch (l.shape) {
			case 2 -> Math.abs(Math.sqrt(x * x + y * y) - end) < t + 0.05;
			case 3 -> Math.abs(Math.max(ax, ay) - end) < t;
			case 4 -> y >= g && y < l.length + t && Math.abs(ax - (y - g)) < l.thickness * 0.75;
			default -> ax < t && ay >= g && ay < end && !(l.shape == 1 && y < 0) || ay < t && ax >= g && ax < end;
		};
	}

	private static Rows trace(Look l, int extraGap) {
		int gap = l.gap + (l.shape == DRAWN || l.shape == 5 ? 0 : extraGap);
		int reach = l.shape == DRAWN ? GRID : (int) Math.ceil((gap + l.length + l.thickness) * 1.05) + Math.max(1, l.dotSize);
		int r = Math.min(110, reach + l.outline + 1), n = 2 * r + 1;
		boolean[][] f = new boolean[n][n];
		for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) f[y][x] = inside(l, x - r, y - r, gap);
		boolean[][] e = new boolean[n][n];
		int o = l.outline;
		if (o > 0) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
			if (!f[y][x]) continue;
			for (int dy = -o; dy <= o; dy++) for (int dx = -o; dx <= o; dx++) {
				int yy = y + dy, xx = x + dx;
				if (yy >= 0 && xx >= 0 && yy < n && xx < n && !f[yy][xx]) e[yy][xx] = true;
			}
		}
		return new Rows(rows(f, r), rows(e, r));
	}

	/** Joins pixels into as few rectangles as possible: rows first, then equal rows below each other are one row each. */
	private static int[] rows(boolean[][] m, int r) {
		List<Integer> out = new ArrayList<>();
		int n = m.length;
		for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
			if (!m[y][x]) continue;
			int w = 1;
			while (x + w < n && m[y][x + w]) w++;
			int h = 1;
			grow:
			while (y + h < n) {
				for (int i = 0; i < w; i++) if (!m[y + h][x + i]) break grow;
				if (x > 0 && m[y + h][x - 1] || x + w < n && m[y + h][x + w]) break;
				h++;
			}
			for (int yy = y; yy < y + h; yy++) for (int i = 0; i < w; i++) m[yy][x + i] = false;
			out.add(x - r); out.add(y - r); out.add(w); out.add(h);
		}
		return out.stream().mapToInt(i -> i).toArray();
	}

	// ---------------- drawing ----------------
	/** Draws a look around (cx, cy) in GUI units; {@code px} is the size of one of its units in GUI units. Edges are on whole screen pixels. */
	public static void draw(GuiGraphics g, Look l, float cx, float cy, float px, int extraGap, int color, boolean invert) {
		Rows r = l.rows(extraGap);
		g.pose().pushMatrix();
		g.pose().translate(cx, cy);
		float gui = (float) Minecraft.getInstance().getWindow().getGuiScale(), u = px * gui;
		g.pose().scale(1 / gui, 1 / gui);
		int[] e = r.edge();
		if (l.outline > 0 && l.outlineColor >>> 24 != 0) for (int i = 0; i < e.length; i += 4) g.fill(edge(e[i], u), edge(e[i + 1], u), edge(e[i] + e[i + 2], u), edge(e[i + 1] + e[i + 3], u), l.outlineColor);
		int[] f = r.fill();
		for (int i = 0; i < f.length; i += 4) {
			int x = edge(f[i], u), y = edge(f[i + 1], u), x2 = edge(f[i] + f[i + 2], u), y2 = edge(f[i + 1] + f[i + 3], u);
			if (invert) g.fill(RenderPipelines.GUI_INVERT, x, y, x2, y2, 0xFFFFFFFF);
			else g.fill(x, y, x2, y2, color);
		}
		g.pose().popMatrix();
	}

	private static int edge(int units, float u) { return (int) Math.floor(units * u + 0.501f); }

	private static float spread;
	private static long lastNanos;

	/** Called where Minecraft draws its own crosshair. */
	public static void render(GuiGraphics g) {
		Minecraft mc = Minecraft.getInstance();
		Look l = look;
		long now = System.nanoTime();
		float dt = Math.min(0.1f, (now - lastNanos) / 1e9f);
		lastNanos = now;
		float want = 0;
		if (l.motion != 0 && mc.player != null) {
			if (l.motion == 1) {
				var v = mc.player.getDeltaMovement();
				want = (float) Math.min(8, Math.sqrt(v.x * v.x + v.z * v.z) * 26) + (mc.player.onGround() ? 0 : 3);
			} else want = (1 - mc.player.getAttackStrengthScale(0)) * 9;
		}
		spread += (want - spread) * Math.min(1, dt * 16);
		int c = l.now();
		boolean aimed = l.target && mc.crosshairPickEntity instanceof LivingEntity e && e.isAlive();
		if (aimed) c = l.targetColor;
		float gui = (float) mc.getWindow().getGuiScale();
		// the exact middle of the window, on a pixel edge
		draw(g, l, mc.getWindow().getWidth() / 2 / gui, mc.getWindow().getHeight() / 2 / gui, l.unit(), Math.round(spread), c, l.inverted() && !aimed);
	}

	// ---------------- presets ----------------
	public record Preset(String name, Look look) {}

	/** Every edge of the straight ones is on the edge of a normal pixel, so you can go on drawing on them with whole pixels. */
	public static final List<Preset> PRESETS = List.of(
			preset("Classic", l -> { l.length = 9; l.gap = 0; }),
			preset("Gap", l -> { l.length = 6; l.gap = 5; }),
			preset("Small", l -> { l.length = 4; l.gap = 3; }),
			preset("Dot", l -> { l.shape = 5; l.dotSize = 2; }),
			preset("Circle", l -> { l.shape = 2; l.length = 6; l.gap = 2; l.dot = true; }),
			preset("T", l -> { l.shape = 1; l.length = 6; l.gap = 3; l.dot = true; }),
			preset("X", l -> { l.length = 6; l.gap = 3; l.rotation = 45; }),
			preset("Arrow", l -> { l.shape = 4; l.length = 9; l.gap = 0; }));

	private static Preset preset(String name, java.util.function.Consumer<Look> f) {
		Look l = new Look();
		f.accept(l);
		return new Preset(name, l);
	}

	// ---------------- saving and sharing ----------------
	static JsonObject write(Look l) { return write(l, true); }

	/** @param sheet also a drawing that isn't in use */
	private static JsonObject write(Look l, boolean sheet) {
		JsonObject o = new JsonObject();
		o.addProperty("shape", SHAPES[Math.floorMod(l.shape, SHAPES.length)]);
		o.addProperty("length", l.length);
		o.addProperty("thickness", l.thickness);
		o.addProperty("gap", l.gap);
		o.addProperty("rotation", l.rotation);
		if (l.px > 0) o.addProperty("size", l.px / 2f); // half a normal pixel, as it always was
		o.addProperty("dot", l.dot);
		o.addProperty("roundDot", l.roundDot);
		o.addProperty("dotSize", l.dotSize);
		o.addProperty("outline", l.outline);
		o.addProperty("outlineColor", Ui.hex(l.outlineColor));
		o.addProperty("color", Ui.hex(l.color));
		o.addProperty("colour", COLOURS[Math.floorMod(l.colorMode, COLOURS.length)]);
		o.addProperty("target", l.target);
		o.addProperty("targetColor", Ui.hex(l.targetColor));
		o.addProperty("motion", l.motion);
		if (l.shape == DRAWN || sheet && l.hasDrawing()) {
			StringBuilder b = new StringBuilder(), f = new StringBuilder();
			boolean whole = true;
			for (int i = 0; i < GRID * GRID; i++) {
				int q = quarters(l.pixels, i);
				whole &= q == 0 || q == 15;
				b.append(q == 15 ? '1' : '0');
				f.append(Character.forDigit(q, 16));
			}
			if (whole) o.addProperty("pixels", b.toString()); // older versions know this one
			else o.addProperty("quarters", f.toString());
		}
		return o;
	}

	/** The four quarters of one square of the board as bits: top left, top right, bottom left, bottom right. */
	public static int quarters(boolean[] p, int square) {
		int at = square / GRID * 2 * FINE + square % GRID * 2;
		return (p[at] ? 1 : 0) | (p[at + 1] ? 2 : 0) | (p[at + FINE] ? 4 : 0) | (p[at + FINE + 1] ? 8 : 0);
	}

	private static int num(JsonObject o, String k, int fallback, int min, int max) {
		return o.has(k) ? Math.max(min, Math.min(max, o.get(k).getAsInt())) : fallback;
	}

	static void read(Look l, JsonObject o) {
		if (o.has("shape")) for (int i = 0; i < SHAPES.length; i++) if (SHAPES[i].equals(o.get("shape").getAsString())) l.shape = i;
		l.length = num(o, "length", l.length, 1, 30);
		l.thickness = num(o, "thickness", l.thickness, 1, 10);
		l.gap = num(o, "gap", l.gap, 0, 20);
		l.rotation = num(o, "rotation", l.rotation, 0, 90);
		l.px = o.has("size") ? Math.max(1, Math.min(12, Math.round(o.get("size").getAsFloat() * 2))) : 0;
		if (o.has("dot")) l.dot = o.get("dot").getAsBoolean();
		if (o.has("roundDot")) l.roundDot = o.get("roundDot").getAsBoolean();
		l.dotSize = num(o, "dotSize", l.dotSize, 1, 12);
		l.outline = num(o, "outline", l.outline, 0, 4);
		if (o.has("outlineColor")) l.outlineColor = Ui.parseHex(o.get("outlineColor").getAsString(), l.outlineColor);
		if (o.has("color")) l.color = Ui.parseHex(o.get("color").getAsString(), l.color);
		if (o.has("colour")) for (int i = 0; i < COLOURS.length; i++) if (COLOURS[i].equals(o.get("colour").getAsString())) l.colorMode = i;
		if (o.has("target")) l.target = o.get("target").getAsBoolean();
		if (o.has("targetColor")) l.targetColor = Ui.parseHex(o.get("targetColor").getAsString(), l.targetColor);
		l.motion = num(o, "motion", l.motion, 0, 2);
		if (o.has("pixels") || o.has("quarters")) {
			boolean fine = o.has("quarters");
			String s = o.get(fine ? "quarters" : "pixels").getAsString();
			for (int i = 0; i < GRID * GRID; i++) {
				int q = i >= s.length() ? 0 : fine ? Math.max(0, Character.digit(s.charAt(i), 16)) : s.charAt(i) == '1' ? 15 : 0;
				int at = i / GRID * 2 * FINE + i % GRID * 2;
				l.pixels[at] = (q & 1) != 0;
				l.pixels[at + 1] = (q & 2) != 0;
				l.pixels[at + FINE] = (q & 4) != 0;
				l.pixels[at + FINE + 1] = (q & 8) != 0;
			}
		}
	}

	public static JsonObject save() {
		JsonObject o = write(look);
		o.addProperty("enabled", enabled);
		o.addProperty("version", 3);
		if (originalKept) o.add("original", original == null ? new JsonObject() : write(original, false));
		return o;
	}

	public static void load(JsonObject o) {
		// up to Vanta 1.5 every crosshair started with a thin outline; now none does
		if (!o.has("version") && num(o, "outline", 0, 0, 4) == 1) o.addProperty("outline", 0);
		if (num(o, "version", 0, 0, 99) < 3) {
			older(o, o.has("enabled") && o.get("enabled").getAsBoolean());
			if (o.has("original")) older(o.getAsJsonObject("original"), true);
		}
		if (o.has("enabled")) enabled = o.get("enabled").getAsBoolean();
		read(look, o);
		if (o.has("original")) {
			JsonObject was = o.getAsJsonObject("original");
			original = null;
			if (was.has("shape")) read(original = new Look(), was);
			originalKept = true;
		}
	}

	/** Up to mod 1.6.13 a drawn square was half as wide. One in use keeps its size; an untouched one gets the normal size. */
	private static void older(JsonObject o, boolean used) {
		if (!o.has("size")) return;
		float size = o.get("size").getAsFloat();
		if (!used && size == 2) o.remove("size");
		else if (o.has("shape") && SHAPES[DRAWN].equals(o.get("shape").getAsString())) o.addProperty("size", size / 2);
	}

	/** A short text with the whole crosshair in it, to send to someone else. */
	public static String code() {
		JsonObject o = write(look, false); // a drawing that isn't in use stays private
		o.addProperty("v", 3);
		return "VX1-" + Base64.getUrlEncoder().withoutPadding().encodeToString(o.toString().getBytes(StandardCharsets.UTF_8));
	}

	/** @return false when the text is not a crosshair code */
	public static boolean fromCode(String s) {
		try {
			if (s == null || s.length() > 4000 || !s.trim().startsWith("VX1-")) return false;
			Look l = new Look();
			JsonObject o = JsonParser.parseString(new String(Base64.getUrlDecoder().decode(s.trim().substring(4)), StandardCharsets.UTF_8)).getAsJsonObject();
			if (!o.has("v")) older(o, true);
			read(l, o);
			look = l;
			enabled = true;
			return true;
		} catch (RuntimeException e) {
			return false;
		}
	}
}
