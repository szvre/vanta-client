package com.vantaclient.hud;

import com.google.gson.JsonObject;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Vanilla HUD parts Vanta can move, rescale or hide. Each one is drawn by its own method in
 * Minecraft's Gui class; GuiMixin wraps that method in a transform (see begin/end), so the vanilla
 * drawing itself is untouched. The editor box is the area the element normally covers.
 */
public enum VanillaElement {
	HOTBAR("Hotbar & status bars", "Hotbar, health, hunger, armour, air and experience"),
	BOSSBAR("Boss bars", "Boss and raid health bars"),
	SCOREBOARD("Scoreboard", "The sidebar used by servers and minigames"),
	ACTIONBAR("Action bar", "Messages above the hotbar"),
	TITLE("Titles", "Big title and subtitle text"),
	EFFECTS("Effect icons", "Vanilla potion effect icons in the top right");

	public final String label;
	public final String description;
	public boolean visible = true;
	public int dx = 0, dy = 0;
	public float scale = 1f;

	VanillaElement(String label, String description) {
		this.label = label;
		this.description = description;
	}

	/** The point the element scales around (its natural anchor on screen). */
	public int anchorX(int sw) {
		return switch (this) {
			case SCOREBOARD, EFFECTS -> sw;
			default -> sw / 2;
		};
	}

	public int anchorY(int sh) {
		return switch (this) {
			case HOTBAR -> sh;
			case BOSSBAR, EFFECTS -> 0;
			case SCOREBOARD, TITLE -> sh / 2;
			case ACTIONBAR -> sh - 68;
		};
	}

	/** Untransformed box {x, y, w, h} the element covers, for the editor. */
	public int[] baseBox(int sw, int sh) {
		return switch (this) {
			case HOTBAR -> new int[]{sw / 2 - 91, sh - 40, 182, 40};
			case BOSSBAR -> new int[]{sw / 2 - 91, 2, 182, 20};
			case SCOREBOARD -> new int[]{sw - 104, sh / 2 - 50, 102, 100};
			case ACTIONBAR -> new int[]{sw / 2 - 90, sh - 74, 180, 12};
			case TITLE -> new int[]{sw / 2 - 110, sh / 2 - 34, 220, 48};
			case EFFECTS -> new int[]{sw - 58, 1, 56, 26};
		};
	}

	/** Transformed box (what the editor shows and drags). */
	public int[] box(int sw, int sh) {
		int[] b = baseBox(sw, sh);
		int ax = anchorX(sw), ay = anchorY(sh);
		float x0 = ax + dx + (b[0] - ax) * scale;
		float y0 = ay + dy + (b[1] - ay) * scale;
		return new int[]{Math.round(x0), Math.round(y0), Math.round(b[2] * scale), Math.round(b[3] * scale)};
	}

	public boolean isDefault() { return visible && dx == 0 && dy == 0 && Math.abs(scale - 1f) < 0.001f; }

	public void reset() { visible = true; dx = 0; dy = 0; scale = 1f; }

	// ---------- rendering hooks (called from GuiMixin) ----------
	private boolean pushed;

	/** @return false when the element is hidden (the vanilla method is cancelled). */
	public boolean begin(GuiGraphics g) {
		pushed = false;
		if (!visible) return false;
		if (dx == 0 && dy == 0 && Math.abs(scale - 1f) < 0.001f) return true;
		int ax = anchorX(g.guiWidth()), ay = anchorY(g.guiHeight());
		g.pose().pushMatrix();
		g.pose().translate(ax + dx, ay + dy);
		g.pose().scale(scale, scale);
		g.pose().translate(-ax, -ay);
		pushed = true;
		return true;
	}

	public void end(GuiGraphics g) {
		if (pushed) {
			g.pose().popMatrix();
			pushed = false;
		}
	}

	public JsonObject save() {
		JsonObject o = new JsonObject();
		o.addProperty("visible", visible);
		o.addProperty("dx", dx);
		o.addProperty("dy", dy);
		o.addProperty("scale", scale);
		return o;
	}

	public void load(JsonObject o) {
		if (o.has("visible")) visible = o.get("visible").getAsBoolean();
		if (o.has("dx")) dx = o.get("dx").getAsInt();
		if (o.has("dy")) dy = o.get("dy").getAsInt();
		if (o.has("scale")) scale = Math.max(0.5f, Math.min(2.5f, o.get("scale").getAsFloat()));
	}
}
