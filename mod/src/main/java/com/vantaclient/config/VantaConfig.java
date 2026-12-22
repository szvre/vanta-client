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
	public int configVersion = 2;
	/** How see-through Vanta panels are (0.6 - 1). */
	public float panelOpacity = 0.95f;
	public boolean cornerLogo = true;
	/** Vanta's main menu design (MainMenu.STYLES), or "classic" for Minecraft's own buttons with Vanta's beside them. */
	public String menuStyle = "centred";
	/** No Vanta (or Mod Menu) on Minecraft's menus at all; the HUD, Right Shift and the speed-ups keep working. */
	public boolean hideClient = false;
	/** Minecraft's own Realms button on the classic main menu. */
	public boolean realmsButton = false;
	/** Colour of the window's title bar: an index into TitleBar.NAMES. */
	public int titleBar = 0;
	public int titleBarColor = 0xFF14141C;
	/** How often text HUDs work out their values (per second); drawing is still every frame. */
	public int hudRefresh = 20;
	/** Friends see that you're playing (and on which server, unless you hide it in the launcher). */
	public boolean showOnline = true;
	/** The one-click performance setup last picked ("" = none). */
	public String perfPreset = "";
	/** Clouds|particles|shadows from before High FPS was picked ("" when High FPS is not active). */
	public String savedLook = "";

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
		try {
			JsonObject o = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
			if (o.has("accent")) accent = Ui.parseHex(o.get("accent").getAsString(), accent);
			if (o.has("snapping")) snapping = o.get("snapping").getAsBoolean();
			if (o.has("localCape")) localCape = o.get("localCape").getAsBoolean();
			if (o.has("menuBlur")) menuBlur = o.get("menuBlur").getAsBoolean();
			if (o.has("titleScreen")) titleScreen = o.get("titleScreen").getAsBoolean();
			if (o.has("minecraftMenus")) minecraftMenus = o.get("minecraftMenus").getAsBoolean();
			if (o.has("roundness")) roundness = Math.max(0f, Math.min(1.5f, o.get("roundness").getAsFloat()));
			int ver = o.has("configVersion") ? o.get("configVersion").getAsInt() : 1;
			if (ver < 2 && roundness == 1f) roundness = 0.75f; // the new default
			configVersion = 2;
			if (o.has("panelOpacity")) panelOpacity = Math.max(0.6f, Math.min(1f, o.get("panelOpacity").getAsFloat()));
			if (o.has("showOnline")) showOnline = o.get("showOnline").getAsBoolean();
			if (o.has("perfPreset")) perfPreset = o.get("perfPreset").getAsString();
			if (o.has("savedLook")) savedLook = o.get("savedLook").getAsString();
			if (o.has("cornerLogo")) cornerLogo = o.get("cornerLogo").getAsBoolean();
			if (o.has("menuStyle")) menuStyle = o.get("menuStyle").getAsString();
			if (o.has("hideClient")) hideClient = o.get("hideClient").getAsBoolean();
			if (o.has("realmsButton")) realmsButton = o.get("realmsButton").getAsBoolean();
			if (o.has("titleBar")) titleBar = Math.floorMod(o.get("titleBar").getAsInt(), com.vantaclient.util.TitleBar.NAMES.length);
			if (o.has("titleBarColor")) titleBarColor = Ui.parseHex(o.get("titleBarColor").getAsString(), titleBarColor);
			if (o.has("crosshair")) com.vantaclient.hud.Crosshair.load(o.getAsJsonObject("crosshair"));
			if (o.has("hudRefresh")) hudRefresh = Math.max(4, Math.min(60, o.get("hudRefresh").getAsInt()));
			Ui.minecraftFont = minecraftMenus;
			if (o.has("modules")) {
				JsonObject mods = o.getAsJsonObject("modules");
				for (HudModule m : Hud.MODULES) if (mods.has(m.id)) m.load(mods.getAsJsonObject(m.id));
			}
			if (o.has("vanilla")) {
				JsonObject v = o.getAsJsonObject("vanilla");
				for (VanillaElement e : VanillaElement.values()) if (v.has(e.name())) e.load(v.getAsJsonObject(e.name()));
			}
		} catch (Exception e) {
			VantaClient.LOG.warn("Vanta: could not read {} ({}), using defaults", f, e.toString());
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
		o.addProperty("titleBarColor", Ui.hex(titleBarColor));
		o.add("crosshair", com.vantaclient.hud.Crosshair.save());
		o.addProperty("showOnline", showOnline);
		o.addProperty("perfPreset", perfPreset);
		o.addProperty("savedLook", savedLook);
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
