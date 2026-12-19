package com.vantaclient.hud;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;

/** A one-line "Label value" module. Subclasses supply the label and the live value. */
public abstract class TextModule extends HudModule {
	protected TextModule(String id, String name, String description, Category category, boolean enabled, float x, float y) {
		super(id, name, description, category, enabled, x, y);
	}

	protected abstract String label();
	/** Current value, or null when there is nothing to show (module hides outside the editor). */
	protected abstract String value();
	protected String sample() { return "123"; }

	@Override protected boolean hasLabel() { return true; }

	@Override public boolean visible() { return current() != null; }

	// The value is worked out a few times a second (Appearance → HUD text updates), not on every
	// frame, and the split text is reused until it changes: no work or garbage per frame.
	private String cached;
	private long cachedAt;
	private boolean hasCached;
	private String partsKey;
	private java.util.List<String[]> partsCache;
	private String widthKey;
	private int widthCache;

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
	private String lv, lf, ll;
	private boolean lfont, lvalid;
	private net.minecraft.util.FormattedCharSequence[] segs = new net.minecraft.util.FormattedCharSequence[0];
	private boolean[] segValue = new boolean[0];
	private int[] segX = new int[0];
	private int lineW;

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
		java.util.List<Boolean> isVal = new java.util.ArrayList<>();
		int i = 0;
		while (i < f.length()) {
			int a = f.indexOf('{', i);
			if (a < 0) { text.add(f.substring(i)); isVal.add(false); break; }
			if (a > i) { text.add(f.substring(i, a)); isVal.add(false); }
			int b = f.indexOf('}', a);
			if (b < 0) { text.add(f.substring(a)); isVal.add(false); break; }
			String key = f.substring(a + 1, b);
			if (key.equalsIgnoreCase("value")) { text.add(v); isVal.add(true); }
			else if (key.equalsIgnoreCase("label")) { text.add(lab == null ? "" : lab); isVal.add(false); }
			else { text.add(f.substring(a, b + 1)); isVal.add(false); }
			i = b + 1;
		}
		// trim the line's outer spaces, drop empty pieces, then lay the pieces out once
		java.util.List<net.minecraft.util.FormattedCharSequence> seqs = new java.util.ArrayList<>();
		java.util.List<Boolean> vals = new java.util.ArrayList<>();
		java.util.List<Integer> xs = new java.util.ArrayList<>();
		int x = 0;
		boolean first = true;
		for (int k = 0; k < text.size(); k++) {
			String t = text.get(k);
			if (first) t = t.stripLeading();
			if (k == text.size() - 1) t = t.stripTrailing();
			if (t.isEmpty()) continue;
			first = false;
			var seq = Ui.t(t).getVisualOrderText();
			seqs.add(seq);
			vals.add(isVal.get(k));
			xs.add(x);
			x += Ui.font().width(seq);
		}
		segs = seqs.toArray(new net.minecraft.util.FormattedCharSequence[0]);
		segValue = new boolean[vals.size()];
		segX = new int[xs.size()];
		for (int k = 0; k < segValue.length; k++) { segValue[k] = vals.get(k); segX[k] = xs.get(k); }
		lineW = x;
	}

	@Override public int contentWidth(boolean preview) {
		layout(preview);
		return lineW;
	}
	@Override public int contentHeight(boolean preview) { return 8; }

	@Override
	protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
		layout(preview);
		int x0 = alignX(lineW, w);
		var font = Ui.font();
		for (int k = 0; k < segs.length; k++) {
			int c = segValue[k] || !colourLabel ? textColor : labelColor;
			g.drawString(font, segs[k], x0 + segX[k], 0, c, shadow);
		}
	}
}
