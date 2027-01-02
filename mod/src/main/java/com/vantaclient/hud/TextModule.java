package com.vantaclient.hud;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;

/**
 * A "Label value" module. Subclasses supply the label and the live value. A value can have more than
 * one line (\n) and parts in other colours, see {@link #LABEL} and {@link #COLOUR}.
 */
public abstract class TextModule extends HudModule {
	protected TextModule(String id, String name, String description, Category category, boolean enabled, float x, float y) {
		super(id, name, description, category, enabled, x, y);
	}

	protected abstract String label();
	/** Current value, or null when there is nothing to show (module hides outside the editor). */
	protected abstract String value();
	protected String sample() { return "123"; }

	/** Inside a value: what follows is drawn in the label colour, as the value again, or in partColor(0 to 9). */
	protected static final String LABEL = "\u0001l", VALUE = "\u0001v", COLOUR = "\u0001";
	protected int partColor(int i) { return textColor; }
	/** The value's own colour (e.g. red for a bad ping). */
	protected int valueColor() { return textColor; }

	@Override protected boolean hasLabel() { return true; }
	@Override protected String labelText() { String l = label(); return l == null ? "" : l; }
	@Override protected String liveValue() {
		String v = current();
		return (v == null ? sample() : v).replaceAll("\u0001.", "").replace('\n', ' ').strip();
	}

	@Override public boolean visible() { return current() != null; }

	// The value is worked out a few times a second (Appearance → HUD text updates), not on every
	// frame, and the split text is reused until it changes: no work or garbage per frame.
	private String cached;
	private long cachedAt;
	private boolean hasCached;

	protected final String current() {
		long now = System.nanoTime();
		long period = 1_000_000_000L / Math.max(1, com.vantaclient.config.VantaConfig.get().hudRefresh);
		if (!hasCached || now - cachedAt >= period) {
			cached = value();
			cachedAt = now;
			hasCached = true;
		}
		return cached;
	}

	// ---- layout, rebuilt only when the value, format, label or font changes ----
	// (compared field by field, so a frame where nothing changed allocates nothing)
	private static final int LINE = 10;
	private String lv, lf, ll;
	private boolean lfont, lvalid;
	private record Part(net.minecraft.util.FormattedCharSequence text, char kind, int x, int line) {}
	private Part[] parts = new Part[0];
	private int[] lineW = new int[0];
	private int widest;

	private void layout(boolean preview) {
		String v = current();
		if (v == null) v = preview ? sample() : "";
		String f = hasLabel() ? format : "{value}";
		if (f == null || f.isBlank()) f = "{value}";
		String lab = label();
		boolean font = Ui.minecraftFont;
		if (lvalid && font == lfont && v.equals(lv) && f.equals(lf) && java.util.Objects.equals(lab, ll)) return;
		lv = v; lf = f; ll = lab; lfont = font; lvalid = true;
		// split "{label} {value}" style formats into pieces
		java.util.List<String> text = new java.util.ArrayList<>();
		java.util.List<Character> kind = new java.util.ArrayList<>();
		int i = 0;
		while (i < f.length()) {
			int a = f.indexOf('{', i);
			if (a < 0) { add(text, kind, f.substring(i), 'l'); break; }
			if (a > i) add(text, kind, f.substring(i, a), 'l');
			int b = f.indexOf('}', a);
			if (b < 0) { add(text, kind, f.substring(a), 'l'); break; }
			String key = f.substring(a + 1, b);
			if (key.equalsIgnoreCase("value")) add(text, kind, v, 'v');
			else if (key.equalsIgnoreCase("label")) add(text, kind, lab == null ? "" : lab, 'l');
			else if (key.equalsIgnoreCase("line")) add(text, kind, "\n", 'l');
			else add(text, kind, f.substring(a, b + 1), 'l');
			i = b + 1;
		}
		// trim the outer spaces of every line, drop empty pieces and lines, then lay the pieces out once
		java.util.List<Part> out = new java.util.ArrayList<>();
		java.util.List<Integer> widths = new java.util.ArrayList<>();
		int x = 0;
		widest = 0;
		for (int k = 0; k < text.size(); k++) {
			String t = text.get(k);
			if (t.equals("\n")) {
				if (x > 0) { widths.add(x); x = 0; }
				continue;
			}
			if (x == 0) t = t.stripLeading();
			if (k == text.size() - 1 || text.get(k + 1).equals("\n")) t = t.stripTrailing();
			if (t.isEmpty()) continue;
			var seq = Ui.t(t).getVisualOrderText();
			out.add(new Part(seq, kind.get(k), x, widths.size()));
			x += Ui.font().width(seq);
			widest = Math.max(widest, x);
		}
		if (x > 0 || widths.isEmpty()) widths.add(x);
		parts = out.toArray(new Part[0]);
		lineW = widths.stream().mapToInt(Integer::intValue).toArray();
	}

	/** Adds a piece, cut at line breaks and colour marks; a line break is a piece of its own. */
	private static void add(java.util.List<String> text, java.util.List<Character> kind, String s, char k) {
		int from = 0;
		for (int i = 0; i <= s.length(); i++) {
			char c = i < s.length() ? s.charAt(i) : '\n';
			if (c != '\n' && c != '\u0001') continue;
			if (i > from) { text.add(s.substring(from, i)); kind.add(k); }
			from = i + 1;
			if (i == s.length()) break;
			if (c == '\n') { text.add("\n"); kind.add(k); }
			else if (i + 1 < s.length()) { k = s.charAt(++i); from = i + 1; }
		}
	}

	@Override public int contentWidth(boolean preview) {
		layout(preview);
		return Math.max(widest, minWidth);
	}
	@Override public int contentHeight(boolean preview) {
		layout(preview);
		return lineW.length * LINE - 2;
	}

	@Override
	protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
		layout(preview);
		var font = Ui.font();
		int value = rainbow ? textColor : valueColor();
		for (Part p : parts) {
			int c = p.kind == 'v' ? value : p.kind == 'l' ? colourLabel ? labelColor : textColor : rainbow ? textColor : partColor(p.kind - '0');
			g.drawString(font, p.text, alignX(lineW[p.line], w) + p.x, p.line * LINE, c, shadow);
		}
	}
}
