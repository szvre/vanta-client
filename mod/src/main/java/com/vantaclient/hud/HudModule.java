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
	public float scale = 1f;
	public int textColor = 0xFFFFFFFF;
	public int labelColor = 0xFFA9B4FF;
	public boolean showLabel = true;
	/** What a text module shows: {label} and {value} are replaced (e.g. "{value}" alone). */
	public String format = "{label} {value}";
	/** Draw the label (and any fixed text) in the label colour; off = everything in the text colour. */
	public boolean colourLabel = true;
	/** Inter like the launcher (true) or Minecraft's pixel font. */
	public boolean vantaFont = true;
	public boolean background = true;
	public int bgColor = 0x8C0E0E12;
	public boolean border = false;
	public int borderColor = 0x55FFFFFF;
	public boolean shadow = true;
	public int align = 0; // 0 left, 1 centre, 2 right
	public int radius = 3;
	public int padding = 4;

	protected final List<Setting<?>> settings = new ArrayList<>();
	protected final List<Setting<?>> ownSettings = new ArrayList<>();

	protected HudModule(String id, String name, String description, Category category, boolean enabled, float x, float y) {
		this.id = id;
		this.name = name;
		this.description = description;
		this.category = category;
		this.enabled = false; // nothing is on until the player turns it on
		this.x = x;
		this.y = y;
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
				settings.add(new Setting.Text("format", "Text ({label} and {value} are filled in)", 48, () -> format, v -> format = v));
				settings.add(new Setting.Action("formatValue", "Show only the value", () -> format = "{value}").when(() -> !format.equals("{value}")));
				settings.add(new Setting.Action("formatReset", "Back to label + value", () -> format = "{label} {value}").when(() -> !format.equals("{label} {value}")));
			}
			settings.add(new Setting.Choice("vantaFont", "Font", new String[]{"Vanta", "Minecraft / resource pack"}, () -> vantaFont ? 0 : 1, v -> vantaFont = v == 0) {
				@Override public com.google.gson.JsonElement write() { return new com.google.gson.JsonPrimitive(vantaFont); }
				@Override public void read(com.google.gson.JsonElement e) { vantaFont = e.getAsBoolean(); }
			});
			settings.add(new Setting.Color("textColor", "Text colour", () -> textColor, v -> textColor = v));
			if (hasLabel()) {
				settings.add(new Setting.Bool("colourLabel", "Coloured label", () -> colourLabel, v -> colourLabel = v));
				settings.add(new Setting.Color("labelColor", "Label colour", () -> labelColor, v -> labelColor = v).when(() -> colourLabel));
			}
			settings.add(new Setting.Bool("shadow", "Text shadow", () -> shadow, v -> shadow = v));
			settings.add(new Setting.Choice("align", "Alignment", new String[]{"Left", "Centre", "Right"}, () -> align, v -> align = v));
			settings.add(new Setting.Header("Box"));
			settings.add(new Setting.Num("scale", "Size", 0.5f, 3f, 0.05f, "x", () -> scale, v -> scale = v));
			settings.add(new Setting.Bool("background", "Background", () -> background, v -> background = v));
			settings.add(new Setting.Color("bgColor", "Background colour", () -> bgColor, v -> bgColor = v).when(() -> background));
			settings.add(new Setting.Bool("border", "Border", () -> border, v -> border = v));
			settings.add(new Setting.Color("borderColor", "Border colour", () -> borderColor, v -> borderColor = v).when(() -> border));
			settings.add(new Setting.Num("radius", "Corner radius", 0, 8, 1, "px", () -> (float) radius, v -> radius = Math.round(v)).when(() -> background || border));
			settings.add(new Setting.Num("padding", "Padding", 0, 10, 1, "px", () -> (float) padding, v -> padding = Math.round(v)));
		}
		return settings;
	}

	protected boolean hasLabel() { return false; }

	// ---------------- layout ----------------
	public abstract int contentWidth(boolean preview);
	public abstract int contentHeight(boolean preview);
	protected abstract void renderContent(GuiGraphics g, int w, int h, boolean preview);

	/** Should it draw at all right now (outside the editor)? */
	public boolean visible() { return true; }

	public int boxW(boolean preview) {
		boolean old = Ui.minecraftFont;
		Ui.minecraftFont = !vantaFont;
		try { return contentWidth(preview) + padding * 2; } finally { Ui.minecraftFont = old; }
	}
	public int boxH(boolean preview) { return contentHeight(preview) + padding * 2; }
	public int width(boolean preview) { return Math.round(boxW(preview) * scale); }
	public int height(boolean preview) { return Math.round(boxH(preview) * scale); }

	public int screenX(int sw, boolean preview) { return Math.round(x * Math.max(0, sw - width(preview))); }
	public int screenY(int sh, boolean preview) { return Math.round(y * Math.max(0, sh - height(preview))); }

	public void setScreenPos(int px, int py, int sw, int sh, boolean preview) {
		int fw = Math.max(1, sw - width(preview));
		int fh = Math.max(1, sh - height(preview));
		x = Math.max(0, Math.min(1, px / (float) fw));
		y = Math.max(0, Math.min(1, py / (float) fh));
	}

	public final void render(GuiGraphics g, int sw, int sh, boolean preview) {
		if (!preview && !visible()) return;
		// work the size out once per frame (it used to be measured four times)
		int bw = boxW(preview), bh = boxH(preview);
		int px = Math.round(x * Math.max(0, sw - Math.round(bw * scale)));
		int py = Math.round(y * Math.max(0, sh - Math.round(bh * scale)));
		g.pose().pushMatrix();
		g.pose().translate(px, py);
		g.pose().scale(scale, scale);
		if (background) Ui.round(g, 0, 0, bw, bh, radius, bgColor);
		if (border) Ui.outline(g, 0, 0, bw, bh, radius, borderColor);
		g.pose().translate(padding, padding);
		boolean old = Ui.minecraftFont;
		Ui.minecraftFont = !vantaFont;
		try {
			renderContent(g, bw - padding * 2, bh - padding * 2, preview);
		} finally {
			Ui.minecraftFont = old;
		}
		g.pose().popMatrix();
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
