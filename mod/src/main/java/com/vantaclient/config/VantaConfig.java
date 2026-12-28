package com.vantaclient.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.vantaclient.VantaClient;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.VanillaElement;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Saves the HUD layout and client settings as JSON. Per instance by default
 * (<game dir>/config/vanta/hud.json); the launcher can pass -Dvanta.config=<file> to share one
 * layout between instances.
 */
public final class VantaConfig {
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static final VantaConfig INSTANCE = new VantaConfig();

	public int accent = 0xFF7C8CFF;
	public boolean snapping = true;
	public boolean localCape = true;
	public boolean menuBlur = true;
	public boolean titleScreen = true;
	/** Vanta menus in Minecraft's font (follows your resource pack) instead of Inter. */
	public boolean minecraftMenus = false;
	/** Corner roundness of Vanta panels and buttons (0 = square, 1 = normal, 1.5 = round). */
	public float roundness = 0.75f;
	/** config format, for one-time migrations */
	public int configVersion = 4;
	/** How see-through Vanta panels are (0.6 - 1). */
	public float panelOpacity = 0.95f;
	public boolean cornerLogo = true;
	/** Vanta's main menu design (MainMenu.STYLES), or "classic" for Minecraft's own buttons with Vanta's beside them. */
	public String menuStyle = "rail";
	/** No Vanta (or Mod Menu) on Minecraft's menus at all; the HUD, Right Shift and the speed-ups keep working. */
	public boolean hideClient = false;
	/** Minecraft's own Realms button on the classic main menu. */
	public boolean realmsButton = false;
	/** Colour of the window's title bar: an index into TitleBar.NAMES. */
	public int titleBar = 1;
	/** In a window, leave room on the graphics card for Windows and other programs. */
	public boolean windowRoom = true; // "Smooth picture": in fullscreen too since 1.6.9, the name in the file stayed
	public int titleBarColor = 0xFF14141C;
	/** How often text HUDs work out their values (per second); drawing is still every frame. */
	public int hudRefresh = 20;
	/** Friends see that you're playing (and on which server, unless you hide it in the launcher). */
	public boolean showOnline = true;
	/** The one-click performance setup last picked ("" = none). */
	public String perfPreset = "";
	/** Clouds|particles|shadows from before High FPS was picked ("" when High FPS is not active). */
	public String savedLook = "";
	/** Minecraft's "30 FPS after a minute without input" was switched off once; what you choose later stays. */
	public boolean idleFpsChecked;
	/** Minecraft's tutorial pop-ups and the caution page before Multiplayer were switched off once. */
	public boolean hintsChecked;

	public static VantaConfig get() { return INSTANCE; }

	public static Path dir() {
		return Minecraft.getInstance().gameDirectory.toPath().resolve("config").resolve("vanta");
	}

	public static Path file() {
		String custom = System.getProperty("vanta.config");
		if (custom != null && !custom.isBlank()) return Path.of(custom);
		return dir().resolve("hud.json");
	}

	public void load() {
		Path f = file();
		if (!Files.exists(f)) return;
		boolean ok = true;
		try {
			JsonObject o = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
			ok = part("crosshair", () -> { if (o.has("crosshair")) com.vantaclient.hud.Crosshair.load(o.getAsJsonObject("crosshair")); });
			JsonObject mods = o.has("modules") && o.get("modules").isJsonObject() ? o.getAsJsonObject("modules") : new JsonObject();
			for (HudModule m : Hud.MODULES) if (mods.has(m.id)) ok &= part(m.id, () -> m.load(mods.getAsJsonObject(m.id)));
			JsonObject v = o.has("vanilla") && o.get("vanilla").isJsonObject() ? o.getAsJsonObject("vanilla") : new JsonObject();
			for (VanillaElement e : VanillaElement.values()) if (v.has(e.name())) ok &= part(e.name(), () -> e.load(v.getAsJsonObject(e.name())));
			if (o.has("accent")) accent = Ui.parseHex(o.get("accent").getAsString(), accent);
			if (o.has("snapping")) snapping = o.get("snapping").getAsBoolean();
			if (o.has("localCape")) localCape = o.get("localCape").getAsBoolean();
			if (o.has("menuBlur")) menuBlur = o.get("menuBlur").getAsBoolean();
			if (o.has("titleScreen")) titleScreen = o.get("titleScreen").getAsBoolean();
			if (o.has("minecraftMenus")) minecraftMenus = o.get("minecraftMenus").getAsBoolean();
			if (o.has("roundness")) roundness = Math.max(0f, Math.min(1.5f, o.get("roundness").getAsFloat()));
			int ver = o.has("configVersion") ? o.get("configVersion").getAsInt() : 1;
			if (ver < 2 && roundness == 1f) roundness = 0.75f; // the new default
			if (ver < 4) { // Vanta's font was the default until Minecraft's became it: a font picked for a HUD that is on stays
				boolean untouched = Hud.MODULES.stream().filter(m -> mods.has(m.id)).allMatch(m -> m.vantaFont);
				for (HudModule m : Hud.MODULES) if (untouched || !m.enabled) m.vantaFont = false;
			}
			configVersion = 4;
			if (o.has("panelOpacity")) panelOpacity = Math.max(0.6f, Math.min(1f, o.get("panelOpacity").getAsFloat()));
			if (o.has("showOnline")) showOnline = o.get("showOnline").getAsBoolean();
			if (o.has("perfPreset")) perfPreset = o.get("perfPreset").getAsString();
			if (o.has("savedLook")) savedLook = o.get("savedLook").getAsString();
			if (o.has("idleFpsChecked")) idleFpsChecked = o.get("idleFpsChecked").getAsBoolean();
			if (o.has("hintsChecked")) hintsChecked = o.get("hintsChecked").getAsBoolean();
			if (o.has("cornerLogo")) cornerLogo = o.get("cornerLogo").getAsBoolean();
			if (o.has("menuStyle")) menuStyle = o.get("menuStyle").getAsString();
			if (o.has("hideClient")) hideClient = o.get("hideClient").getAsBoolean();
			if (o.has("realmsButton")) realmsButton = o.get("realmsButton").getAsBoolean();
			if (o.has("titleBar")) titleBar = Math.floorMod(o.get("titleBar").getAsInt(), com.vantaclient.util.TitleBar.NAMES.length);
			if (ver < 3 && titleBar == 0) titleBar = 1; // black was the default until dark grey became it
			if (o.has("windowRoom")) windowRoom = o.get("windowRoom").getAsBoolean();
			if (o.has("titleBarColor")) titleBarColor = Ui.parseHex(o.get("titleBarColor").getAsString(), titleBarColor);
			if (o.has("hudRefresh")) hudRefresh = Math.max(4, Math.min(60, o.get("hudRefresh").getAsInt()));
			Ui.minecraftFont = minecraftMenus;
		} catch (Exception e) {
			ok = false;
			VantaClient.LOG.warn("Vanta: could not read all of {} ({}), using defaults for the rest", f, e.toString());
		}
		if (ok) return;
		try { // the next save writes over it, so what was in there is kept beside it
			Files.copy(f, f.resolveSibling(f.getFileName() + ".unreadable"), StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			VantaClient.LOG.warn("Vanta: could not keep a copy of {}: {}", f, e.toString());
		}
	}

	/** One damaged part of the file must not take the rest with it. */
	private static boolean part(String name, Runnable load) {
		try {
			load.run();
			return true;
		} catch (RuntimeException e) {
			VantaClient.LOG.warn("Vanta: could not read the settings of {}: {}", name, e.toString());
			return false;
		}
	}

	public void save() {
		JsonObject o = new JsonObject();
		o.addProperty("version", 1);
		o.addProperty("accent", Ui.hex(accent));
		o.addProperty("snapping", snapping);
		o.addProperty("localCape", localCape);
		o.addProperty("menuBlur", menuBlur);
		o.addProperty("titleScreen", titleScreen);
		o.addProperty("minecraftMenus", minecraftMenus);
		o.addProperty("roundness", roundness);
		o.addProperty("configVersion", configVersion);
		o.addProperty("panelOpacity", panelOpacity);
		o.addProperty("cornerLogo", cornerLogo);
		o.addProperty("menuStyle", menuStyle);
		o.addProperty("hideClient", hideClient);
		o.addProperty("realmsButton", realmsButton);
		o.addProperty("titleBar", titleBar);
		o.addProperty("windowRoom", windowRoom);
		o.addProperty("titleBarColor", Ui.hex(titleBarColor));
		o.add("crosshair", com.vantaclient.hud.Crosshair.save());
		o.addProperty("showOnline", showOnline);
		o.addProperty("perfPreset", perfPreset);
		o.addProperty("savedLook", savedLook);
		o.addProperty("idleFpsChecked", idleFpsChecked);
		o.addProperty("hintsChecked", hintsChecked);
		o.addProperty("hudRefresh", hudRefresh);
		JsonObject mods = new JsonObject();
		for (HudModule m : Hud.MODULES) mods.add(m.id, m.save());
		o.add("modules", mods);
		JsonObject v = new JsonObject();
		for (VanillaElement e : VanillaElement.values()) v.add(e.name(), e.save());
		o.add("vanilla", v);
		Path f = file();
		try {
			Files.createDirectories(f.getParent());
			Path tmp = f.resolveSibling(f.getFileName() + ".tmp");
			Files.writeString(tmp, GSON.toJson(o), StandardCharsets.UTF_8);
			Files.move(tmp, f, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		} catch (IOException e) {
			VantaClient.LOG.warn("Vanta: could not save {}: {}", f, e.toString());
		}
	}
}
