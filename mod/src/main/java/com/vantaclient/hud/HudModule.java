package com.vantaclient.hud;

import com.google.gson.JsonObject;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;

import java.util.ArrayList;
import java.util.List;

/**
 * Base for every Vanta HUD element. Position is stored as a fraction of the free screen space
 * (0 = left/top edge, 1 = right/bottom edge), so layouts keep their place at any window size
 * or GUI scale. Content is measured in unscaled GUI pixels and drawn inside a padded box.
 */
public abstract class HudModule {
	public enum Category { INFO, PVP, PLAYER, WORLD, TIME, MISC }

	public final String id;
	public final String name;
	public final String description;
	public final Category category;

	public boolean enabled;
	public float x, y;
	private final float firstX, firstY;
	public float scale = 1f;
	public int textColor = 0xFFFFFFFF;
	public int labelColor = 0xFFA9B4FF;
	public boolean showLabel = true;
	/** What a text module shows: {label} and {value} are replaced (e.g. "{value}" alone). */
	public String format = "{label} {value}";
	/** Draw the label (and any fixed text) in the label colour; off = everything in the text colour. */
	public boolean colourLabel = true;
	/** Inter like the launcher (true) or Minecraft's own font, which follows the resource pack (the default). */
	public boolean vantaFont = false;
	public boolean background = true;
	public int bgColor = 0x8C0E0E12;
	public boolean border = false;
	public int borderColor = 0x55FFFFFF;
	public boolean shadow = true;
	public int align = 0; // 0 left, 1 centre, 2 right
	public int radius = 3;
	public int padding = 4;
	/** A text box at least this wide, so it doesn't change its size with every number. */
	public int minWidth = 0;
	/** Text runs through the colours of the rainbow. */
	public boolean rainbow = false;

	protected final List<Setting<?>> settings = new ArrayList<>();
	protected final List<Setting<?>> ownSettings = new ArrayList<>();

	protected HudModule(String id, String name, String description, Category category, boolean enabled, float x, float y) {
		this.id = id;
		this.name = name;
		this.description = description;
		this.category = category;
		this.enabled = false; // nothing is on until the player turns it on
		this.x = firstX = x;
		this.y = firstY = y;
	}

	/** Module-specific options first, then the shared style options. */
	public List<Setting<?>> settings() {
		if (settings.isEmpty()) {
			if (!ownSettings.isEmpty()) {
				settings.add(new Setting.Header("Module"));
				settings.addAll(ownSettings);
			}
			settings.add(new Setting.Header("Text"));
			if (hasLabel()) {
				settings.add(new Setting.Choice("labelPlace", "Label", LABELS, this::labelPlace, this::labelPlace) { // only another way to set the text below
					@Override public com.google.gson.JsonElement write() { return null; }
					@Override public void read(com.google.gson.JsonElement e) {}
				});
				settings.add(new Setting.Text("format", "Text (Shift+Enter: new line)", 96, () -> format, v -> format = v).live(this::shownFormat, this::shownFormat, this::liveValue));
				settings.add(new Setting.Action("addValue", "Put the live value back in", () -> format = (format + " {value}").strip()).when(() -> !format.contains("{value}") && !format.isBlank()));
			}
			settings.add(new Setting.Choice("vantaFont", "Font", new String[]{"Vanta", "Minecraft / resource pack"}, () -> vantaFont ? 0 : 1, v -> vantaFont = v == 0) {
				@Override public com.google.gson.JsonElement write() { return new com.google.gson.JsonPrimitive(vantaFont); }
				@Override public void read(com.google.gson.JsonElement e) { vantaFont = e.getAsBoolean(); }
			});
			settings.add(new Setting.Bool("rainbow", "Rainbow text", () -> rainbow, v -> rainbow = v));
			settings.add(new Setting.Color("textColor", "Text colour", () -> textColor, v -> textColor = v).when(() -> !rainbow));
			if (hasLabel()) {
				settings.add(new Setting.Bool("colourLabel", "Coloured label", () -> colourLabel, v -> colourLabel = v));
				settings.add(new Setting.Color("labelColor", "Label colour", () -> labelColor, v -> labelColor = v).when(() -> colourLabel && !rainbow));
			}
			settings.add(new Setting.Bool("shadow", "Text shadow", () -> shadow, v -> shadow = v));
			settings.add(new Setting.Choice("align", "Alignment", new String[]{"Left", "Centre", "Right"}, () -> align, v -> align = v));
			settings.add(new Setting.Header("Box"));
			settings.add(new Setting.Num("scale", "Size", 0.5f, 3f, 0.05f, "x", () -> scale, v -> scale = v));
			settings.add(new Setting.Bool("background", "Background", () -> background, v -> background = v).when(this::framed));
			settings.add(new Setting.Color("bgColor", "Background colour", () -> bgColor, v -> bgColor = v).when(() -> background && framed()));
			settings.add(new Setting.Bool("border", "Border", () -> border, v -> border = v).when(this::framed));
			settings.add(new Setting.Color("borderColor", "Border colour", () -> borderColor, v -> borderColor = v).when(() -> border && framed()));
			settings.add(new Setting.Num("radius", "Corner radius", 0, 8, 1, "px", () -> (float) radius, v -> radius = Math.round(v)).when(() -> (background || border) && framed()));
			settings.add(new Setting.Num("padding", "Padding", 0, 10, 1, "px", () -> (float) padding, v -> padding = Math.round(v)).when(this::framed));
			if (this instanceof TextModule) settings.add(new Setting.Num("minWidth", "Smallest width", 0, 200, 5, "px", () -> (float) minWidth, v -> minWidth = Math.round(v)));
			settings.add(new Setting.Action("firstPlace", "Back to its first place", () -> { detach(); this.x = firstX; this.y = firstY; }));
			settings.add(new Setting.Action("copyStyle", "Use this text and box style on every HUD", this::copyStyleToAll));
		}
		return settings;
	}

	private static final String[] LABELS = {"Before", "After", "Above", "Below", "Hidden", "Own text"};
	private static final List<String> FORMATS = List.of("{label} {value}", "{value} {label}", "{label}{line}{value}", "{value}{line}{label}", "{value}");
	private int labelPlace() {
		int i = FORMATS.indexOf(format);
		return i < 0 ? FORMATS.size() : i;
	}
	private void labelPlace(int i) { // "own text" comes from typing one, so going through the list skips it
		format = FORMATS.get(i < FORMATS.size() ? i : labelPlace() == 0 ? FORMATS.size() - 1 : 0);
	}

	/** The text as its field shows it: the real label, and one character for the value and for a line break. */
	public final String shownFormat() {
		String lab = labelText(), s = format;
		if (s.contains("{label}")) s = lab.isEmpty() ? s.replace("{label}", "").strip() : s.replace("{label}", lab);
		return s.replace("{value}", String.valueOf(Setting.Text.VALUE)).replace("{line}", String.valueOf(Setting.Text.LINE));
	}
	/** Takes what was typed. The label stays a placeholder while it is in there unchanged, so it can still follow the module. */
	public final void shownFormat(String s) {
		String lab = labelText();
		int i = lab.isEmpty() ? -1 : s.indexOf(lab);
		if (i >= 0) s = s.substring(0, i) + "{label}" + s.substring(i + lab.length());
		format = s.replace(String.valueOf(Setting.Text.VALUE), "{value}").replace(String.valueOf(Setting.Text.LINE), "{line}");
	}
	protected String labelText() { return ""; }
	/** The value right now as plain text on one line, or an example when there is none. */
	protected String liveValue() { return ""; }

	protected boolean hasLabel() { return false; }

	/** False for modules that draw their own boxes (hotbar slots): no background, border or padding around them. */
	protected boolean framed() { return true; }
	private int pad() { return framed() ? padding : 0; }

	/** A fixed spot that follows something else on screen (e.g. the hotbar), or null when it stands free. */
	protected int[] anchor(int sw, int sh, int w, int h) { return null; }
	/** Moved by hand in the editor: let go of the fixed spot. */
	protected void detach() {}

	private void copyStyleToAll() {
		for (HudModule m : Hud.MODULES) {
			if (m == this) continue;
			m.vantaFont = vantaFont;
			m.rainbow = rainbow;
			m.textColor = textColor;
			m.colourLabel = colourLabel;
			m.labelColor = labelColor;
			m.shadow = shadow;
			m.scale = scale;
			m.background = background;
			m.bgColor = bgColor;
			m.border = border;
			m.borderColor = borderColor;
			m.radius = radius;
			m.padding = padding;
		}
	}

	// ---------------- layout ----------------
	public abstract int contentWidth(boolean preview);
	public abstract int contentHeight(boolean preview);
	protected abstract void renderContent(GuiGraphics g, int w, int h, boolean preview);

	/** Should it draw at all right now (outside the editor)? */
	public boolean visible() { return true; }

	public int boxW(boolean preview) {
		boolean old = Ui.minecraftFont;
		Ui.minecraftFont = !vantaFont;
		try { return contentWidth(preview) + pad() * 2; } finally { Ui.minecraftFont = old; }
	}
	public int boxH(boolean preview) {
		boolean old = Ui.minecraftFont;
		Ui.minecraftFont = !vantaFont;
		try { return contentHeight(preview) + pad() * 2; } finally { Ui.minecraftFont = old; }
	}
	public int width(boolean preview) { return Math.round(boxW(preview) * scale); }
	public int height(boolean preview) { return Math.round(boxH(preview) * scale); }

	private int[] anchored(boolean preview) {
		var win = mc().getWindow();
		return anchor(win.getGuiScaledWidth(), win.getGuiScaledHeight(), width(preview), height(preview));
	}
	public int screenX(int sw, boolean preview) {
		int[] a = anchored(preview);
		return a != null ? a[0] : Math.round(x * Math.max(0, sw - width(preview)));
	}
	public int screenY(int sh, boolean preview) {
		int[] a = anchored(preview);
		return a != null ? a[1] : Math.round(y * Math.max(0, sh - height(preview)));
	}

	public void setScreenPos(int px, int py, int sw, int sh, boolean preview) {
		detach();
		int fw = Math.max(1, sw - width(preview));
		int fh = Math.max(1, sh - height(preview));
		x = Math.max(0, Math.min(1, px / (float) fw));
		y = Math.max(0, Math.min(1, py / (float) fh));
	}

	public final void render(GuiGraphics g, int sw, int sh, boolean preview) {
		if (!preview && !visible()) return;
		// work the size out once per frame (it used to be measured four times)
		int bw = boxW(preview), bh = boxH(preview);
		int sbw = Math.round(bw * scale), sbh = Math.round(bh * scale), pad = pad();
		int[] a = anchor(sw, sh, sbw, sbh);
		int px = a != null ? a[0] : Math.round(x * Math.max(0, sw - sbw));
		int py = a != null ? a[1] : Math.round(y * Math.max(0, sh - sbh));
		g.pose().pushMatrix();
		g.pose().translate(px, py);
		g.pose().scale(scale, scale);
		if (background && framed()) Ui.round(g, 0, 0, bw, bh, radius, bgColor);
		if (border && framed()) Ui.outline(g, 0, 0, bw, bh, radius, borderColor);
		g.pose().translate(pad, pad);
		boolean old = Ui.minecraftFont;
		Ui.minecraftFont = !vantaFont;
		int ownText = textColor, ownLabel = labelColor;
		if (rainbow) textColor = labelColor = Ui.hsv((System.currentTimeMillis() % 5000) / 5000f + py / 400f, 0.6f, 1f, 255);
		try {
			renderContent(g, bw - pad * 2, bh - pad * 2, preview);
		} finally {
			textColor = ownText;
			labelColor = ownLabel;
			Ui.minecraftFont = old;
			g.pose().popMatrix(); // also when drawing failed, or everything after it would be drawn in the wrong place
		}
	}

	/** x for a text line of width tw inside a content area of width w, honouring alignment. */
	protected int alignX(int tw, int w) {
		return align == 1 ? (w - tw) / 2 : align == 2 ? w - tw : 0;
	}

	protected static Minecraft mc() { return Minecraft.getInstance(); }

	// ---------------- persistence ----------------
	public JsonObject save() {
		JsonObject o = new JsonObject();
		o.addProperty("enabled", enabled);
		o.addProperty("x", x);
		o.addProperty("y", y);
		for (Setting<?> s : settings()) s.save(o);
		return o;
	}

	public void load(JsonObject o) {
		if (o.has("enabled")) enabled = o.get("enabled").getAsBoolean();
		// older layouts: "showLabel": false meant value only
		if (o.has("showLabel") && !o.get("showLabel").getAsBoolean() && !o.has("format")) format = "{value}";
		if (o.has("x")) x = Math.max(0, Math.min(1, o.get("x").getAsFloat()));
		if (o.has("y")) y = Math.max(0, Math.min(1, o.get("y").getAsFloat()));
		for (Setting<?> s : settings()) s.load(o);
	}
}
