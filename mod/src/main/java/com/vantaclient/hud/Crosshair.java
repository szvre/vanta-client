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
 * setting changes. It replaces the picture Minecraft draws, so everything else (hidden in third
 * person, the attack indicator, F3) stays as it was.
 */
public final class Crosshair {
	private Crosshair() {}

	public static final String[] SHAPES = {"Cross", "T", "Circle", "Square", "Arrow", "Dot only", "Draw your own"};
	public static final int DRAWN = 6, GRID = 15;

	public static final String[] COLOURS = {"White", "Black", "Inverted", "Own colour", "Rainbow"};
	public static final int WHITE = 0, BLACK = 1, INVERTED = 2, OWN = 3, RAINBOW = 4;

	/** Everything about how one crosshair looks. */
	public static final class Look {
		public int shape, length = 6, thickness = 2, gap = 3, rotation, size = 2;
		public boolean dot, roundDot;
		public int dotSize = 2;
		public int outline = 1, outlineColor = 0xB0000000;
		public int color = 0xFFFFFFFF;
		/** Index into COLOURS. */
		public int colorMode;
		public boolean target;
		public int targetColor = 0xFFFF5555;
		public int motion; // 0 still, 1 opens while moving, 2 opens until the next hit is charged
		public boolean[] pixels = new boolean[GRID * GRID];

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

	// ---------------- shape to pixels ----------------
	private static boolean inside(Look l, int px, int py, int gap) {
		if (l.shape == DRAWN) {
			int gx = px + GRID / 2, gy = py + GRID / 2;
			return gx >= 0 && gy >= 0 && gx < GRID && gy < GRID && l.pixels[gy * GRID + gx];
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
			case 4 -> y >= 0 && y < l.length + t && Math.abs(ax - (y - gap)) < l.thickness * 0.75 && y >= gap;
			default -> ax < t && ay >= g && ay < end && !(l.shape == 1 && y < 0) || ay < t && ax >= g && ax < end;
		};
	}

	private static Rows trace(Look l, int extraGap) {
		int gap = l.gap + (l.shape == DRAWN || l.shape == 5 ? 0 : extraGap);
		int reach = l.shape == DRAWN ? GRID / 2 + 1 : (int) Math.ceil((gap + l.length + l.thickness) * 1.05) + Math.max(1, l.dotSize);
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
	/** Draws a look around (cx, cy) in GUI units; {@code px} is the size of one of its pixels in GUI units. */
	public static void draw(GuiGraphics g, Look l, float cx, float cy, float px, int extraGap, int color, boolean invert) {
		Rows r = l.rows(extraGap);
		g.pose().pushMatrix();
		g.pose().translate(cx, cy);
		g.pose().scale(px, px);
		int[] e = r.edge();
		if (l.outline > 0 && l.outlineColor >>> 24 != 0) for (int i = 0; i < e.length; i += 4) g.fill(e[i], e[i + 1], e[i] + e[i + 2], e[i + 1] + e[i + 3], l.outlineColor);
		int[] f = r.fill();
		for (int i = 0; i < f.length; i += 4) {
			if (invert) g.fill(RenderPipelines.GUI_INVERT, f[i], f[i + 1], f[i] + f[i + 2], f[i + 1] + f[i + 3], 0xFFFFFFFF);
			else g.fill(f[i], f[i + 1], f[i] + f[i + 2], f[i + 1] + f[i + 3], color);
		}
		g.pose().popMatrix();
	}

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
		draw(g, l, mc.getWindow().getWidth() / 2 / gui, mc.getWindow().getHeight() / 2 / gui, l.size / gui, Math.round(spread), c, l.inverted() && !aimed);
	}

	// ---------------- presets ----------------
	public record Preset(String name, Look look) {}

	public static final List<Preset> PRESETS = List.of(
			preset("Classic", l -> { l.length = 9; l.gap = 0; l.outline = 0; l.colorMode = INVERTED; }),
			preset("Gap", l -> { l.length = 6; l.gap = 4; }),
			preset("Small", l -> { l.length = 4; l.gap = 2; l.colorMode = OWN; l.color = 0xFF55FF7A; }),
			preset("Dot", l -> { l.shape = 5; l.dotSize = 4; l.roundDot = true; }),
			preset("Circle", l -> { l.shape = 2; l.length = 6; l.gap = 2; l.dot = true; }),
			preset("T", l -> { l.shape = 1; l.length = 7; l.gap = 3; l.dot = true; l.colorMode = OWN; l.color = 0xFF55FFFF; }),
			preset("X", l -> { l.length = 6; l.gap = 3; l.rotation = 45; l.colorMode = OWN; l.color = 0xFFFFE25A; }),
			preset("Arrow", l -> { l.shape = 4; l.length = 9; l.gap = 0; l.colorMode = OWN; l.color = 0xFFF472B6; }));

	private static Preset preset(String name, java.util.function.Consumer<Look> f) {
		Look l = new Look();
		f.accept(l);
		return new Preset(name, l);
	}

	// ---------------- saving and sharing ----------------
	static JsonObject write(Look l) {
		JsonObject o = new JsonObject();
		o.addProperty("shape", SHAPES[Math.floorMod(l.shape, SHAPES.length)]);
		o.addProperty("length", l.length);
		o.addProperty("thickness", l.thickness);
		o.addProperty("gap", l.gap);
		o.addProperty("rotation", l.rotation);
		o.addProperty("size", l.size);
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
		if (l.shape == DRAWN) {
			StringBuilder b = new StringBuilder();
			for (boolean p : l.pixels) b.append(p ? '1' : '0');
			o.addProperty("pixels", b.toString());
		}
		return o;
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
		l.size = num(o, "size", l.size, 1, 5);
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
		if (o.has("pixels")) {
			String s = o.get("pixels").getAsString();
			for (int i = 0; i < l.pixels.length; i++) l.pixels[i] = i < s.length() && s.charAt(i) == '1';
		}
	}

	public static JsonObject save() {
		JsonObject o = write(look);
		o.addProperty("enabled", enabled);
		return o;
	}

	public static void load(JsonObject o) {
		if (o.has("enabled")) enabled = o.get("enabled").getAsBoolean();
		read(look, o);
	}

	/** A short text with the whole crosshair in it, to send to someone else. */
	public static String code() {
		return "VX1-" + Base64.getUrlEncoder().withoutPadding().encodeToString(write(look).toString().getBytes(StandardCharsets.UTF_8));
	}

	/** @return false when the text is not a crosshair code */
	public static boolean fromCode(String s) {
		try {
			if (s == null || s.length() > 4000 || !s.trim().startsWith("VX1-")) return false;
			Look l = new Look();
			read(l, JsonParser.parseString(new String(Base64.getUrlDecoder().decode(s.trim().substring(4)), StandardCharsets.UTF_8)).getAsJsonObject());
			look = l;
			enabled = true;
			return true;
		} catch (RuntimeException e) {
			return false;
		}
	}
}
