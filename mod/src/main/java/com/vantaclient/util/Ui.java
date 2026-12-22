package com.vantaclient.util;

import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

/** Drawing helpers shared by the HUD and the Vanta screens (ARGB colours everywhere). */
public final class Ui {
	private Ui() {}

	public static final int BG = 0xF00B0B0E;
	public static final int PANEL = 0xFF131317;
	public static final int PANEL_2 = 0xFF18181D;
	public static final int PANEL_3 = 0xFF202027;
	public static final int BORDER = 0xFF2A2A32;
	public static final int TEXT = 0xFFECECF1;
	public static final int TEXT_2 = 0xFFB4B4BF;
	public static final int MUTED = 0xFF7D7D89;
	public static final int OK = 0xFF4ADE80;
	public static final int BAD = 0xFFF87171;

	public static int accent() { return VantaConfig.get().accent; }

	public static int alpha(int argb, int a) { return (argb & 0x00FFFFFF) | (Math.max(0, Math.min(255, a)) << 24); }

	public static int mix(int a, int b, float t) {
		int aa = a >>> 24, ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255;
		int ba = b >>> 24, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255;
		return (int) (aa + (ba - aa) * t) << 24 | (int) (ar + (br - ar) * t) << 16 | (int) (ag + (bg - ag) * t) << 8 | (int) (ab + (bb - ab) * t);
	}

	public static int hsv(float h, float s, float v, int a) {
		int rgb = java.awt.Color.HSBtoRGB(h, s, v) & 0xFFFFFF;
		return a << 24 | rgb;
	}

	public static Font font() { return Minecraft.getInstance().font; }

	public static void rect(GuiGraphics g, int x, int y, int w, int h, int c) {
		if (w > 0 && h > 0) g.fill(x, y, x + w, y + h, c);
	}

	// ---------------- fonts ----------------
	/** Inter (the launcher's typeface), bundled as assets/vanta/font/ui*.json. */
	public static final FontDescription UI = new FontDescription.Resource(Identifier.fromNamespaceAndPath("vanta", "ui"));
	public static final FontDescription UI_BOLD = new FontDescription.Resource(Identifier.fromNamespaceAndPath("vanta", "ui_bold"));
	private static final Style S_UI = Style.EMPTY.withFont(UI);
	private static final Style S_BOLD = Style.EMPTY.withFont(UI_BOLD);
	/** When true, text helpers use Minecraft's own pixel font (a per-HUD-module choice). */
	public static boolean minecraftFont;

	public static Component t(String s) { return minecraftFont ? Component.literal(s) : Component.literal(s).withStyle(S_UI); }
	public static Component bold(String s) { return minecraftFont ? Component.literal(s) : Component.literal(s).withStyle(S_BOLD); }

	// Laid-out text, reused: building a Component and its visual order every frame for the same
	// string was the HUD's main per-frame cost. One map per font; cleared when it gets large.
	private static final java.util.HashMap<String, net.minecraft.util.FormattedCharSequence> SEQ_UI = new java.util.HashMap<>(), SEQ_MC = new java.util.HashMap<>();

	public static net.minecraft.util.FormattedCharSequence seq(String s) {
		var m = minecraftFont ? SEQ_MC : SEQ_UI;
		var q = m.get(s);
		if (q == null) {
			if (m.size() > 2048) m.clear();
			q = t(s).getVisualOrderText();
			m.put(s, q);
		}
		return q;
	}

	public static void text(GuiGraphics g, String s, int x, int y, int c) { g.drawString(font(), seq(s), x, y, c, false); }
	public static void textBold(GuiGraphics g, String s, int x, int y, int c) { g.drawString(font(), bold(s), x, y, c, false); }
	public static int widthBold(String s) { return font().width(bold(s)); }

	/** Cuts s to fit maxW, adding an ellipsis. */
	public static String clip(String s, int maxW) {
		if (width(s) <= maxW) return s;
		String e = "…";
		int n = s.length();
		while (n > 0 && width(s.substring(0, n) + e) > maxW) n--;
		return s.substring(0, n) + e;
	}

	// ---------------- shapes ----------------
	private static final int[] RADII = {2, 3, 4, 5, 6, 8, 10, 12};
	private static final Identifier[] FILL = new Identifier[RADII.length];
	private static final Identifier[] RING = new Identifier[RADII.length];
	static {
		for (int i = 0; i < RADII.length; i++) {
			FILL[i] = Identifier.fromNamespaceAndPath("vanta", "round/r" + RADII[i]);
			RING[i] = Identifier.fromNamespaceAndPath("vanta", "round/o" + RADII[i]);
		}
	}
	private static int radiusIndex(int r, int w, int h) {
		r = Math.min(r, Math.min(w, h) / 2);
		int best = -1;
		for (int i = 0; i < RADII.length; i++) if (RADII[i] <= r) best = i;
		return best;
	}

	/** Smooth (anti-aliased) filled rounded rectangle. */
	public static void round(GuiGraphics g, int x, int y, int w, int h, int r, int c) {
		if (w <= 0 || h <= 0) return;
		int i = radiusIndex(Math.round(r * VantaConfig.get().roundness), w, h);
		if (i < 0) { g.fill(x, y, x + w, y + h, c); return; }
		g.blitSprite(RenderPipelines.GUI_TEXTURED, FILL[i], x, y, w, h, c);
	}

	/** Smooth 1 px rounded outline. */
	public static void outline(GuiGraphics g, int x, int y, int w, int h, int r, int c) {
		if (w <= 1 || h <= 1) return;
		int i = radiusIndex(Math.round(r * VantaConfig.get().roundness), w, h);
		if (i < 0) { pixelOutline(g, x, y, w, h, 0, c); return; }
		g.blitSprite(RenderPipelines.GUI_TEXTURED, RING[i], x, y, w, h, c);
	}

	/** A white icon sprite (assets/vanta/textures/gui/sprites/icon/<name>.png), tinted. */
	public static void icon(GuiGraphics g, String name, int x, int y, int size, int c) {
		if (name.startsWith("vanta")) { // the real logo: in its own colours, or white on buttons
			g.blit(RenderPipelines.GUI_TEXTURED, name.equals("vanta") ? com.vantaclient.screen.VantaBadge.LOGO : com.vantaclient.screen.VantaBadge.WHITE, x, y, 0f, 0f, size, size, 128, 128, 128, 128);
			return;
		}
		g.blitSprite(RenderPipelines.GUI_TEXTURED, Identifier.fromNamespaceAndPath("vanta", "icon/" + name), x, y, size, size, c);
	}

	/** Filled rounded rectangle with no overlapping fills (so translucent colours stay even). */
	public static void pixelRound(GuiGraphics g, int x, int y, int w, int h, int r, int c) {
		if (w <= 0 || h <= 0) return;
		r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
		if (r == 0) { g.fill(x, y, x + w, y + h, c); return; }
		g.fill(x + r, y, x + w - r, y + h, c);
		g.fill(x, y + r, x + r, y + h - r, c);
		g.fill(x + w - r, y + r, x + w, y + h - r, c);
		for (int i = 0; i < r; i++) {
			int inset = inset(r, i);
			g.fill(x + inset, y + i, x + r, y + i + 1, c);
			g.fill(x + w - r, y + i, x + w - inset, y + i + 1, c);
			g.fill(x + inset, y + h - 1 - i, x + r, y + h - i, c);
			g.fill(x + w - r, y + h - 1 - i, x + w - inset, y + h - i, c);
		}
	}

	private static int inset(int r, int row) {
		double dy = r - row - 0.5;
		return (int) Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
	}

	/** 1 px rounded outline. */
	public static void pixelOutline(GuiGraphics g, int x, int y, int w, int h, int r, int c) {
		if (w <= 1 || h <= 1) return;
		r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
		g.fill(x + r, y, x + w - r, y + 1, c);
		g.fill(x + r, y + h - 1, x + w - r, y + h, c);
		g.fill(x, y + r, x + 1, y + h - r, c);
		g.fill(x + w - 1, y + r, x + w, y + h - r, c);
		int prev = r; // inset of the row above (the straight edge counts as r)
		for (int i = 0; i < r; i++) {
			int in = inset(r, i);
			int to = Math.min(r, Math.max(in + 1, prev));
			g.fill(x + in, y + i, x + to, y + i + 1, c);
			g.fill(x + w - to, y + i, x + w - in, y + i + 1, c);
			g.fill(x + in, y + h - 1 - i, x + to, y + h - i, c);
			g.fill(x + w - to, y + h - 1 - i, x + w - in, y + h - i, c);
			prev = in;
		}
	}

	public static void text(GuiGraphics g, String s, int x, int y, int c, boolean shadow) {
		g.drawString(font(), seq(s), x, y, c, shadow);
	}

	public static void textCentered(GuiGraphics g, String s, int cx, int y, int c, boolean shadow) {
		g.drawString(font(), t(s), cx - width(s) / 2, y, c, shadow);
	}

	public static void textScaled(GuiGraphics g, String s, float x, float y, float scale, int c, boolean shadow) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(scale, scale);
		g.drawString(font(), t(s), 0, 0, c, shadow);
		g.pose().popMatrix();
	}

	public static int width(String s) { return font().width(seq(s)); }

	/** Wrapped paragraph; returns the y below it. */
	public static int wrap(GuiGraphics g, String s, int x, int y, int w, int c) {
		for (var line : font().split(t(s), w)) {
			g.drawString(font(), line, x, y, c, false);
			y += 11;
		}
		return y;
	}

	public static boolean inside(double mx, double my, int x, int y, int w, int h) {
		return mx >= x && my >= y && mx < x + w && my < y + h;
	}

	/** Toggle pill like the launcher's. */
	public static void toggle(GuiGraphics g, int x, int y, boolean on, float hover) {
		int w = 22, h = 12;
		round(g, x, y, w, h, 6, on ? accent() : mix(PANEL_3, 0xFF34343D, hover));
		int k = on ? x + w - 10 : x + 2;
		round(g, k, y + 2, 8, 8, 4, on ? 0xFF0B0B10 : MUTED);
	}

	public static void slider(GuiGraphics g, int x, int y, int w, float t) {
		t = Math.max(0, Math.min(1, t));
		round(g, x, y + 4, w, 3, 1, PANEL_3);
		round(g, x, y + 4, Math.max(2, (int) (w * t)), 3, 1, accent());
		int kx = x + (int) ((w - 8) * t);
		round(g, kx, y + 1, 9, 9, 4, TEXT);
	}

	public static void button(GuiGraphics g, int x, int y, int w, int h, String label, boolean primary, boolean hover) {
		int bg = primary ? accent() : hover ? PANEL_3 : PANEL_2;
		if (primary && hover) bg = mix(bg, 0xFFFFFFFF, 0.12f);
		round(g, x, y, w, h, 5, bg);
		if (!primary) outline(g, x, y, w, h, 5, hover ? 0xFF3A3A44 : BORDER);
		textCentered(g, label, x + w / 2, y + (h - 8) / 2, primary ? 0xFF0B0B10 : TEXT, false);
	}

	/** Button with an icon before the label. */
	public static void iconButton(GuiGraphics g, int x, int y, int w, int h, String icon, String label, boolean primary, boolean hover) {
		int bg = primary ? accent() : hover ? PANEL_3 : PANEL_2;
		if (primary && hover) bg = mix(bg, 0xFFFFFFFF, 0.12f);
		round(g, x, y, w, h, 5, bg);
		if (!primary) outline(g, x, y, w, h, 5, hover ? 0xFF3A3A44 : BORDER);
		int fg = primary ? 0xFF0B0B10 : TEXT;
		int tw = width(label) + 13;
		int sx = x + (w - tw) / 2;
		icon(g, icon, sx, y + (h - 9) / 2, 9, fg);
		text(g, label, sx + 13, y + (h - 8) / 2, fg, false);
	}

	/** Minimises the game window, so a window Vanta opens (Explorer, a picture, a file dialog) shows on top. */
	public static void minimizeGame() {
		net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getInstance();
		mc.execute(() -> window(mc.getWindow().handle(), "glfwIconifyWindow", "SDL_MinimizeWindow"));
	}

	/** Brings the game window back after a file dialog. */
	public static void restoreGame() {
		net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getInstance();
		mc.execute(() -> {
			long h = mc.getWindow().handle();
			window(h, "glfwRestoreWindow", "SDL_RestoreWindow");
			window(h, "glfwFocusWindow", "SDL_RaiseWindow");
		});
	}

	/** Calls a window function by name: GLFW (1.21.x) or SDL (26.x, which replaced GLFW). */
	private static void window(long handle, String glfw, String sdl) {
		try {
			Class.forName("org.lwjgl.glfw.GLFW").getMethod(glfw, long.class).invoke(null, handle);
			return;
		} catch (ReflectiveOperationException | LinkageError ignored) {
			// not GLFW
		}
		try {
			Class.forName("org.lwjgl.sdl.SDLVideo").getMethod(sdl, long.class).invoke(null, handle);
		} catch (ReflectiveOperationException | LinkageError ignored) {
			// neither available: leave the window as it is
		}
	}

	/** Opens a folder (or a file, with its default app) in Explorer; the game minimises out of the way. */
	public static void openFolder(java.nio.file.Path p) {
		minimizeGame();
		try {
			String os = System.getProperty("os.name", "").toLowerCase(java.util.Locale.ROOT);
			String[] cmd = os.contains("win") ? new String[]{"explorer.exe", p.toAbsolutePath().toString()}
					: os.contains("mac") ? new String[]{"open", p.toAbsolutePath().toString()} : new String[]{"xdg-open", p.toAbsolutePath().toString()};
			new ProcessBuilder(cmd).start();
		} catch (Exception ignored) {
		}
	}

	public static String hex(int argb) {
		return String.format("#%08X", argb);
	}

	public static int parseHex(String s, int fallback) {
		try {
			String h = s.trim().replace("#", "");
			if (h.length() == 6) return 0xFF000000 | Integer.parseUnsignedInt(h, 16);
			if (h.length() == 8) return (int) Long.parseLong(h, 16);
		} catch (Exception ignored) {
		}
		return fallback;
	}
}
