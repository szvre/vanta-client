package com.vantaclient.dev;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.hud.Crosshair;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.modules.WidgetModules;
import com.vantaclient.perf.Modes;
import com.vantaclient.screen.MainMenu;
import com.vantaclient.screen.VantaMenuScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.input.MouseButtonInfo;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * Developer test for the main menus, the crosshair, the title bar and the newer HUD modules
 * (-Dvanta.selftest=menus; never active in a normal game). Presses every button of every main menu
 * and saves pictures into screenshots/. Log lines start with "Vanta selftest:".
 */
public final class MenuTest {
	public static final boolean ACTIVE = "menus".equals(System.getProperty("vanta.selftest"));
	private record Step(int pause, Runnable run) {}
	private static final ArrayDeque<Step> steps = new ArrayDeque<>();
	private static boolean planned;
	private static int wait, worldWait, problems;

	private MenuTest() {}

	private static void log(String m) { VantaClient.LOG.info("Vanta selftest: {}", m); }
	private static void bad(String m) { problems++; log("PROBLEM " + m); }
	private static void step(int wait, Runnable r) { steps.add(new Step(wait, r)); }
	private static void shot(String name) {
		Minecraft mc = Minecraft.getInstance();
		Screenshot.grab(mc.gameDirectory, "vanta-selftest-" + name + ".png", mc.getMainRenderTarget(), 1, c -> log("screenshot " + name));
	}
	private static void title() {
		Minecraft mc = Minecraft.getInstance();
		mc.setScreen(new TitleScreen());
	}

	public static void tick(Minecraft mc) {
		if (!planned) {
			if (mc.screen == null || mc.getOverlay() != null) return;
			planned = true;
			log("first screen: " + mc.screen.getClass().getSimpleName() + ", master " + mc.options.getSoundSourceOptionInstance(SoundSource.MASTER).get() + ", music " + mc.options.getSoundSourceOptionInstance(SoundSource.MUSIC).get());
			if (!(mc.screen instanceof TitleScreen)) bad("the first screen isn't the main menu");
			plan(mc);
			wait = 60;
			return;
		}
		if (wait > 0) { wait--; return; }
		if (worldWait > 0) {
			if (mc.player != null && mc.level != null && mc.screen == null) { worldWait = 0; wait = 60; steps.addFirst(new Step(20, () -> inWorld(mc))); }
			else if (++worldWait > 1200) { bad("no world"); worldWait = 0; step(0, mc::stop); }
			return;
		}
		Step s = steps.poll();
		if (s == null) return;
		try {
			s.run.run();
		} catch (Throwable t) {
			bad(t.toString());
			VantaClient.LOG.error("Vanta selftest failure", t);
		}
		if (wait == 0) wait = s.pause;
	}

	/** Adding, cancelling, accepting and removing friends in game; needs a stand-in for the launcher (VANTA_SELFTEST_BRIDGE). */
	private static void friends(Minecraft mc) {
		List<net.minecraft.client.multiplayer.PlayerInfo> here = new ArrayList<>();
		String[][] p = {{"00000000-0000-4000-8000-000000000001", "Rowan_B"}, {"00000000-0000-4000-8000-000000000006", "CopperJay"}, {"00000000-0000-4000-8000-000000000007", "FernHollow"}, {"00000000-0000-2000-8000-000000000008", "NPC_Shop"}};
		for (String[] s : p) here.add(new net.minecraft.client.multiplayer.PlayerInfo(new com.mojang.authlib.GameProfile(java.util.UUID.fromString(s[0]), s[1]), false));
		step(40, () -> { mc.options.guiScale().set(0); mc.getWindow().setWindowed(1280, 720); com.vantaclient.screen.FriendsScreen.playersForTest = here; mc.setScreen(new VantaMenuScreen(new TitleScreen())); });
		step(4, () -> shot("friends-menu"));
		step(40, () -> { VantaMenuScreen v = (VantaMenuScreen) mc.screen; int[] at = v.friendsAt(); v.mouseClicked(new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(com.mojang.blaze3d.platform.InputConstants.MOUSE_BUTTON_LEFT, 0)), false); });
		step(4, () -> shot("friends-offline"));
		act(mc, "retry", null, "online | Friend requests: | BlueHeron | Friends: | Rowan_B | mossy | Quartzite99 | Sent requests: | tallgrass | On this server: | CopperJay | FernHollow | ");
		step(4, () -> shot("friends-list"));
		step(20, () -> mc.screen.mouseScrolled(30, 150, 0, -20));
		step(4, () -> shot("friends-list-end"));
		step(4, () -> ((com.vantaclient.screen.FriendsScreen) mc.screen).typedForTest(true));
		step(4, () -> com.vantaclient.util.TitleBar.show(6)); // minimised and back: Windows then puts it in front, and only that window gets letters
		step(10, () -> com.vantaclient.util.TitleBar.show(9));
		step(20, () -> { if (!com.vantaclient.util.TitleBar.type("abc")) log("the window is not in front, nothing typed"); });
		step(4, () -> typed(mc, "friend name", "abc", ((com.vantaclient.screen.FriendsScreen) mc.screen).typedForTest(false)));
		step(2, () -> ((com.vantaclient.screen.FriendsScreen) mc.screen).typeForTest("nobody"));
		act(mc, "add", null, "There is no Minecraft player called nobody.");
		step(2, () -> ((com.vantaclient.screen.FriendsScreen) mc.screen).typeForTest("NewPal"));
		act(mc, "add", null, "tallgrass | NewPal | On this server: | CopperJay | FernHollow | Friend request sent to NewPal");
		act(mc, "plus", "FernHollow", "NewPal | FernHollow | On this server: | CopperJay | Friend request sent to FernHollow");
		act(mc, "cancel", "tallgrass", "Sent requests: | NewPal | FernHollow | On this server:");
		act(mc, "yes", "BlueHeron", "online | Rowan_B | mossy | Quartzite99 | BlueHeron | Sent");
		act(mc, "open", "mossy", "mossy");
		act(mc, "remove", null, "mossy");
		step(4, () -> shot("friends-remove"));
		act(mc, "remove", null, "online | Rowan_B | Quartzite99 | BlueHeron | Sent");
		step(30, () -> mc.getWindow().setWindowed(854, 480));
		step(4, () -> shot("friends-small"));
		step(20, () -> { VantaMenuScreen v = new VantaMenuScreen(new TitleScreen()); mc.setScreen(v); int[] at = v.realmsAt(); v.mouseClicked(new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); });
		step(4, () -> { String n = mc.screen == null ? "nothing" : mc.screen.getClass().getName(); if (!n.contains("ealms") && !n.endsWith("class_4394") && !n.endsWith("class_4325")) bad("the Realms button opened " + n); });
		step(4, () -> { log(problems + " problems"); log("DONE"); });
	}
	/** Letters sent the way Windows sends them must arrive in Vanta's own text fields (26.3 only sends them on request). */
	private static void typed(Minecraft mc, String where, String expect, String got) {
		log("typing into the " + where + ": " + got + (mc.isWindowActive() ? "" : " (window not in front)"));
		if (!expect.equals(got)) bad("typing " + expect + " into the " + where + " gave: " + got);
	}
	private static void act(Minecraft mc, String what, String name, String expect) {
		step(30, () -> ((com.vantaclient.screen.FriendsScreen) mc.screen).clickForTest(what, name));
		step(2, () -> { String l = ((com.vantaclient.screen.FriendsScreen) mc.screen).listForTest(); log("friends " + what + ": " + l); if (!l.contains(expect)) bad("after " + what + " the list is: " + l); });
	}

	/** The HUD page and its search. */
	private static void typing(Minecraft mc) {
		step(30, () -> { mc.setScreen(new VantaMenuScreen(null, VantaMenuScreen.Page.HUD)); });
		step(4, () -> shot("page-hud"));
		step(4, () -> com.vantaclient.util.TitleBar.show(6)); // minimised and back: Windows then puts it in front, and only that window gets letters
		step(10, () -> com.vantaclient.util.TitleBar.show(9));
		step(20, () -> { log("text input: " + com.vantaclient.compat.TextInput.state(mc)); if (!com.vantaclient.util.TitleBar.type("arm")) log("the window is not in front, nothing typed"); });
		step(4, () -> { VantaMenuScreen v = (VantaMenuScreen) mc.screen; typed(mc, "HUD search", "arm", v.searchedForTest()); shot("page-hud-search"); v.searchForTest("coords"); });
		step(4, () -> { VantaMenuScreen v = (VantaMenuScreen) mc.screen; v.searchClickForTest(2); v.keyPressed(new KeyEvent(InputConstants.KEY_BACKSPACE, 0, 0)); typed(mc, "search, Backspace in the middle", "cords", v.searchedForTest()); v.searchForTest(""); });
		editing(mc);
	}

	private static com.vantaclient.screen.SettingsPanel fields;
	private static String coordsText() { return Hud.byId("coords").format; }
	private static void key(Minecraft mc, int k) { ((VantaMenuScreen) mc.screen).keyPressed(new KeyEvent(k, 0, 0)); }

	/** A click puts the cursor there, and typing and deleting happen there. */
	private static void editing(Minecraft mc) {
		step(10, () -> { Hud.byId("coords").format = "{label} {value}"; fields = ((VantaMenuScreen) mc.screen).openForTest(Hud.byId("coords")); });
		step(4, () -> fields.rowForTest("format")); // scrolls it into view
		step(4, () -> {
			int[] at = fields.rowForTest("format");
			clickAt(mc, at[0] + 40, at[1]);
			if (!Hud.byId("coords").shownFormat().equals("XYZ \uE000")) bad("the text field shows " + Hud.byId("coords").shownFormat());
			for (int i : new int[]{0, 2, 5, 4, 3}) {
				clickAt(mc, fields.letterForTest(i), at[1]);
				if (fields.cursorForTest() != i) bad("a click in front of letter " + i + " puts the cursor at " + fields.cursorForTest());
			}
			fields.charTyped("-");
			typed(mc, "typing in the middle", "{label}- {value}", coordsText());
			key(mc, InputConstants.KEY_BACKSPACE);
			key(mc, InputConstants.KEY_DELETE);
			typed(mc, "Backspace and Delete in the middle", "{label}{value}", coordsText());
			key(mc, InputConstants.KEY_HOME); key(mc, InputConstants.KEY_RIGHT); key(mc, InputConstants.KEY_DELETE);
			typed(mc, "Home, Right, Delete", "XZ{value}", coordsText());
			key(mc, InputConstants.KEY_END); fields.charTyped("!"); key(mc, InputConstants.KEY_LEFT);
			typed(mc, "End, typing", "XZ{value}!", coordsText());
			key(mc, InputConstants.KEY_BACKSPACE);
			typed(mc, "Backspace takes the value as one", "XZ!", coordsText());
			for (String c : "{value}{line}".split("")) fields.charTyped(c);
			typed(mc, "typing the placeholders", "XZ{value}{line}!", coordsText());
			key(mc, InputConstants.KEY_BACKSPACE);
			typed(mc, "Backspace takes the line break", "XZ{value}!", coordsText());
			KeyEvent enter = new KeyEvent(InputConstants.KEY_RETURN, 0, 1);
			if (enter.hasShiftDown()) { // before 1.21.9 only a real key counts
				((VantaMenuScreen) mc.screen).keyPressed(enter);
				typed(mc, "Shift+Enter", "XZ{value}{line}!", coordsText());
				key(mc, InputConstants.KEY_BACKSPACE);
			}
			var left = new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0);
			double a = fields.letterForTest(1), b = fields.letterForTest(2);
			((VantaMenuScreen) mc.screen).mouseClicked(new MouseButtonEvent(a, at[1], left), false);
			((VantaMenuScreen) mc.screen).mouseDragged(new MouseButtonEvent(b, at[1], left), b - a, 0);
			((VantaMenuScreen) mc.screen).mouseReleased(new MouseButtonEvent(b, at[1], left));
			fields.charTyped("YZ");
			typed(mc, "typing over a selection", "{label}{value}!", coordsText());
			b = fields.letterForTest(4);
			((VantaMenuScreen) mc.screen).mouseClicked(new MouseButtonEvent(a, at[1], left), false);
			((VantaMenuScreen) mc.screen).mouseDragged(new MouseButtonEvent(b, at[1], left), b - a, 0);
			((VantaMenuScreen) mc.screen).mouseReleased(new MouseButtonEvent(b, at[1], left));
		});
		step(4, () -> { shot("field-selection"); key(mc, InputConstants.KEY_END); fields.charTyped("{line}Hi"); });
		step(4, () -> {
			for (HudModule m : Hud.MODULES) { // what the field shows turns back into the same text
				String was = m.format;
				for (String f : new String[]{"{label} {value}", "{value}{line}{label}", "My {value}"}) {
					m.format = f;
					String s = m.shownFormat();
					if (s.contains("{")) bad(m.id + " shows " + s);
					m.shownFormat(s);
					if (!m.shownFormat().equals(s)) bad(m.id + ": " + s + " becomes " + m.shownFormat());
				}
				m.format = was;
			}
		});
		step(4, () -> { shot("field-cursor"); Hud.byId("coords").format = "{label} {value}"; mc.setScreen(null); });
	}

	private static void clickAt(Minecraft mc, double x, double y) {
		var e = new MouseButtonEvent(x, y, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0));
		((VantaMenuScreen) mc.screen).mouseClicked(e, false);
		((VantaMenuScreen) mc.screen).mouseReleased(e);
	}

	/** Sets a module's option the way its menu row does. */
	@SuppressWarnings({"unchecked", "rawtypes"})
	private static void option(String module, String key, Object v) {
		for (com.vantaclient.hud.Setting s : Hud.byId(module).settings()) if (s.key.equals(key)) { s.set(v); return; }
		bad(module + " has no option " + key);
	}

	/** The HUD with its options changed, then saved, loaded and compared. */
	private static void hudOptions(Minecraft mc) {
		java.util.Map<String, com.google.gson.JsonObject> before = new java.util.HashMap<>();
		step(20, () -> {
			for (HudModule m : Hud.MODULES) { before.put(m.id, m.save()); m.enabled = false; }
			option("coords", "layout", 1); option("coords", "axisColours", true); option("coords", "nether", true); option("coords", "facing", true); option("coords", "angles", true);
			option("direction", "letters", true); option("direction", "below", true);
			option("potions", "layout", 1); option("potions", "under", true); option("potions", "effectColour", true); option("potions", "roman", false);
			option("keystrokes", "arrows", true); option("keystrokes", "fade", 200f); option("keystrokes", "keySize", 28f); option("keystrokes", "gap", 4f);
			option("fps", "byValue", true); option("memory", "byValue", true); option("memory", "show", 3); option("memory", "labelPlace", 2);
			option("clock", "date", 1); option("speed", "unit", 1); option("health", "show", 1); option("light", "sky", false);
			option("heldcount", "stacks", true); option("heldcount", "name", true); option("angles", "below", true); option("cps", "between", 1); option("daytime", "h24", false);
			option("fps", "minWidth", 60f); option("fps", "align", 1);
			on("coords", "direction", "potions", "keystrokes", "fps", "memory", "clock", "speed", "health", "light", "heldcount", "angles", "cps", "daytime");
		});
		step(4, () -> {
			shot("hud-options");
			for (HudModule m : Hud.MODULES) if (m.enabled) log("at " + m.id + " " + m.width(true) + "x" + m.height(true));
			if (Hud.byId("coords").boxH(true) < 6 * 10) bad("vertical coordinates are only " + Hud.byId("coords").boxH(true) + " high");
			for (HudModule m : Hud.MODULES) {
				var saved = m.save();
				m.load(before.get(m.id));
				if (!m.save().equals(before.get(m.id))) bad(m.id + " doesn't go back: " + before.get(m.id) + " / " + m.save());
				m.load(saved);
				if (!m.save().equals(saved)) bad(m.id + " doesn't load what it saved: " + saved + " / " + m.save());
			}
		});
		step(10, () -> { option("coords", "layout", 0); option("coords", "letters", true); option("coords", "between", 3); option("coords", "showY", false); });
		step(4, () -> shot("hud-options-row"));
		step(10, () -> { var e = new com.vantaclient.screen.HudEditorScreen(null); mc.setScreen(e); });
		step(4, () -> shot("hud-editor"));
		step(4, () -> { for (HudModule m : Hud.MODULES) m.load(before.get(m.id)); mc.setScreen(null); });
	}

	private static void plan(Minecraft mc) {
		VantaConfig c = VantaConfig.get();
		mc.options.pauseOnLostFocus = false;
		mc.options.tutorialStep = net.minecraft.client.tutorial.TutorialSteps.NONE;
		menuSpeed(mc);
		if ("speed".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { for (int i = 0; i < 12; i++) step(20, () -> log("menu second: limit " + mc.getFramerateLimitTracker().getFramerateLimit() + ", FPS " + mc.getFps())); step(20, () -> { log(problems + " problems"); log("DONE"); }); step(0, mc::stop); return; }
		skins();
		if ("accounts".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { step(45, () -> { c.menuStyle = "rail"; title(); }); step(4, () -> shot("main-rail")); accountList(mc, c); step(4, () -> { log(problems + " problems"); log("DONE"); }); return; }
		if (java.util.Set.of("typing", "hud").contains(String.valueOf(System.getenv("VANTA_SELFTEST_ONLY")))) { step(20, () -> { title(); world(mc); }); return; }
		if ("pictures".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { // for the launcher's Main menu settings
			step(40, () -> { mc.options.guiScale().set(0); mc.getWindow().setWindowed(1920, 1080); });
			for (var s : MainMenu.STYLES) { step(30, () -> { c.menuStyle = s.id(); title(); }); step(30, () -> shot("main-" + s.id())); }
			step(10, () -> { log(problems + " problems"); log("DONE"); }); step(0, mc::stop); return;
		}
		if ("pause".equals(System.getenv("VANTA_SELFTEST_ONLY"))) {
			for (int[] s : new int[][]{{1920, 1080}, {854, 480}, {800, 800}}) {
				step(30, () -> { mc.options.guiScale().set(0); mc.getWindow().setWindowed(s[0], s[1]); });
				step(25, () -> { c.menuStyle = "rail"; title(); });
				step(4, () -> shot("rail-" + s[0]));
			}
			step(20, () -> { title(); world(mc); });
			return;
		}
		if ("reconnect".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { reconnect(mc, c); return; }
		if ("friends".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { friends(mc); return; }
		if ("rejoin".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { // joined from the list, so Minecraft's own "last server" stays the old one
			var d = new net.minecraft.client.multiplayer.ServerData("My test server", "localhost:25598", net.minecraft.client.multiplayer.ServerData.Type.OTHER);
			step(45, () -> { mc.options.lastMpIp = "localhost"; c.menuStyle = "rail"; title(); });
			step(4, () -> { if (com.vantaclient.util.LastServer.get(mc) != null) bad("offers a server before any was joined"); });
			step(200, () -> net.minecraft.client.gui.screens.ConnectScreen.startConnecting(mc.screen, mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(d.ip), d, false, null));
			step(200, () -> { if (mc.level == null) bad("did not get into the server"); });
			step(120, () -> log("ping " + com.vantaclient.hud.Stats.livePing()));
			step(10, () -> { com.vantaclient.compat.World.leave(mc, net.minecraft.network.chat.Component.literal("test")); });
			step(40, () -> title());
			step(10, () -> shot("rejoin"));
			step(200, () -> {
				for (var w : mc.screen.children()) if (w instanceof AbstractWidget b && b.getMessage().getString().endsWith("My test server")) { log("button: " + b.getMessage().getString()); b.mouseClicked(new MouseButtonEvent(b.getX() + 3, b.getY() + 3, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); return; }
				bad("no button for the last server");
			});
			step(200, () -> { if (mc.level == null) bad("the button did not join"); else log("the button joined " + mc.getCurrentServer().ip); });
			step(4, () -> { log(problems + " problems"); log("DONE"); });
			return;
		}
		if ("mono".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { // the grey background comes and goes with its design
			for (String id : new String[]{"mono", "centred", "mono"}) {
				step(45, () -> { c.menuStyle = id; title(); });
				step(4, () -> { if (MainMenu.panoramaIsGrey != id.equals("mono")) bad("the background is " + (MainMenu.panoramaIsGrey ? "grey" : "in colour") + " with " + id); shot("main-" + id); });
			}
			step(30, () -> { mc.options.guiScale().set(0); mc.getWindow().setWindowed(854, 480); });
			step(30, () -> title());
			step(4, () -> shot("size-854-mono"));
			step(4, () -> { log(problems + " problems"); log("DONE"); });
			return;
		}
		log("title bar: " + com.vantaclient.util.TitleBar.NAMES[c.titleBar]);
		for (MainMenu.Style s : MainMenu.STYLES) {
			step(45, () -> { c.menuStyle = s.id(); title(); });
			step(4, () -> shot("main-" + s.id()));
			step(4, () -> press(mc, s));
		}
		for (int scale : new int[]{1, 2, 4}) {
			step(30, () -> { c.menuStyle = "centred"; mc.options.guiScale().set(scale); mc.resizeDisplay(); title(); });
			step(4, () -> shot("main-centred-gui" + scale));
		}
		for (int[] size : new int[][]{{854, 480}, {960, 540}, {800, 800}}) {
			step(30, () -> { mc.options.guiScale().set(0); mc.getWindow().setWindowed(size[0], size[1]); });
			for (String id : new String[]{"centred", "rail", "cinematic", "minecraft", "side", "mono", "bar", "classic"}) {
				step(25, () -> { c.menuStyle = id; title(); });
				step(3, () -> { if (id.equals("centred")) log("window " + mc.getWindow().getWidth() + "x" + mc.getWindow().getHeight()); shot("size-" + size[0] + "-" + id); });
			}
		}
		step(30, () -> { mc.getWindow().setWindowed(1920, 1080); c.menuStyle = "centred"; });
		step(30, () -> { c.hideClient = true; title(); });
		step(4, () -> shot("hidden-title"));
		step(30, () -> { c.hideClient = false; mc.setScreen(new VantaMenuScreen(new TitleScreen(), VantaMenuScreen.Page.APPEARANCE)); });
		step(4, () -> shot("page-appearance"));
		step(4, () -> { if (mc.screen instanceof VantaMenuScreen v && v.realmsAt() != null) { int[] at = v.realmsAt(); v.mouseClicked(new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); } });
		step(4, () -> { if (mc.screen != null && !(mc.screen instanceof VantaMenuScreen)) log("Open Realms opens " + mc.screen.getClass().getName()); else bad("Open Realms opened " + mc.screen); });
		// another design picked in the launcher shows while the main menu is open
		step(40, () -> { c.menuStyle = "centred"; title(); choose("bar"); });
		step(10, () -> { if (c.menuStyle.equals("bar")) log("the launcher's choice shows at once"); else bad("the launcher's choice isn't read"); choose("centred"); });
		// a big GUI scale: the pages keep room for their text
		step(30, () -> { mc.options.guiScale().set(4); mc.resizeDisplay(); mc.setScreen(new VantaMenuScreen(new TitleScreen(), VantaMenuScreen.Page.APPEARANCE)); });
		step(4, () -> shot("page-appearance-big"));
		step(30, () -> { mc.options.guiScale().set(0); mc.resizeDisplay(); });
		// the account menu out of the button of every design, and the shadow of a turned player
		for (MainMenu.Style s : MainMenu.STYLES) {
			if (s.id().equals("original")) continue;
			step(20, () -> { c.menuStyle = s.id(); title(); });
			step(20, () -> { for (var w : mc.screen.children()) if (w instanceof AbstractWidget b && (b.getMessage().getString().equals("Switch account") || b.getMessage().getString().equals("Account"))) { b.mouseClicked(new MouseButtonEvent(b.getX() + 3, b.getY() + 3, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); return; } bad(s.id() + ": no account button"); });
			step(4, () -> shot("account-" + s.id()));
		}
		accountList(mc, c);
		step(20, MenuTest::title);
		step(40, () -> { for (var w : mc.screen.children()) if (w instanceof com.vantaclient.screen.AvatarWidget a) a.turnForTest(60, 25); });
		step(4, () -> shot("turned"));
		step(20, () -> { title(); world(mc); });
	}

	/** Several accounts, one that needs a new sign-in, and the question before signing one out. */
	private static void accountList(Minecraft mc, VantaConfig c) {
		step(20, () -> { c.menuStyle = "centred"; title(); });
		step(20, () -> { for (var w : mc.screen.children()) if (w instanceof AbstractWidget b && b.getMessage().getString().equals("Switch account")) { b.mouseClicked(new MouseButtonEvent(b.getX() + 3, b.getY() + 3, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); break; } });
		// after the launcher's own answer, which would replace the made-up list
		step(10, () -> { if (mc.screen instanceof com.vantaclient.screen.AccountScreen a) a.showForTest(com.google.gson.JsonParser.parseString(("{'accounts':[{'id':'1','name':'Flamefrags03942'},{'id':'2','name':'ullc','needsReauth':true},{'id':'5','name':'ExpiredLongName1','needsReauth':true},{'id':'" + mc.getUser().getProfileId() + "','name':'VantaSelfTest'},{'id':'4','name':'SixteenLetters16'}]}").replace('\'', '"')).getAsJsonObject(), "4"); else bad("no account menu"); });
		step(4, () -> shot("account-list"));
	}

	/** The player list with the Vanta logo after your own name. */
	private static void tabList(Minecraft mc) {
		step(4, () -> { mc.setScreen(null); cmd(mc, "scoreboard objectives add tab dummy"); cmd(mc, "scoreboard objectives setdisplay list tab"); });
		step(10, () -> mc.options.keyPlayerList.setDown(true));
		step(6, () -> {
			String n = com.vantaclient.online.VantaOnline.decorate(mc.player.connection.getPlayerInfo(mc.player.getUUID()), net.minecraft.network.chat.Component.literal("me")).getString();
			if (n.equals("me")) bad("no logo after your own name"); else log("player list: logo after your own name");
			shot("tab");
		});
		step(4, () -> { mc.options.keyPlayerList.setDown(false); cmd(mc, "scoreboard objectives remove tab"); });
	}

	/** The bar in the game menu: free of Minecraft's buttons at every size, and each button opens its screen. */
	private static void pauseBar(Minecraft mc) {
		tabList(mc);
		String[] names = {"Vanta menu", "Edit HUD", "Wardrobe", "Friends", "Screenshots", "Account"};
		for (int[] s : new int[][]{{1920, 1080, 0}, {1920, 1080, 1}, {1920, 1080, 2}, {1920, 1080, 3}, {1280, 720, 0}, {854, 480, 0}}) {
			step(30, () -> { mc.getWindow().setWindowed(s[0], s[1]); mc.options.guiScale().set(s[2]); mc.resizeDisplay(); });
			step(20, () -> mc.setScreen(new PauseScreen(true)));
			step(6, () -> {
				int found = 0;
				for (String n : names) {
					AbstractWidget b = widget(mc, n);
					if (b == null) continue;
					found++;
					for (var o : mc.screen.children()) if (o instanceof net.minecraft.client.gui.components.Button v && v.getX() < b.getX() + b.getWidth() && b.getX() < v.getX() + v.getWidth() && v.getY() < b.getY() + b.getHeight() && b.getY() < v.getY() + v.getHeight()) bad(n + " is over " + v.getMessage().getString());
					if (b.getX() + b.getWidth() > mc.screen.width || b.getY() < 0 || b.getY() + b.getHeight() > mc.screen.height) bad(n + " is off the screen");
				}
				int top = 9999, end = 0;
				for (var o : mc.screen.children()) if (o instanceof net.minecraft.client.gui.components.Button v && v.getWidth() >= 90) { top = Math.min(top, v.getY()); end = Math.max(end, v.getY() + v.getHeight()); }
				int[] bar = null;
				for (var o : mc.screen.children()) if (o instanceof AbstractWidget b && MainMenu.barAt(b) != null) bar = MainMenu.barAt(b);
				if (bar == null || bar[0] != top - MainMenu.OVER || bar[0] + bar[1] != end + MainMenu.OVER) bad("the bar is not level with the buttons: " + java.util.Arrays.toString(bar) + ", buttons " + top + " to " + end);
				String at = mc.getWindow().getWidth() + "x" + mc.getWindow().getHeight() + " gui " + s[2];
				if (found == names.length) log("game menu bar at " + at + ": all " + found); else bad("game menu bar at " + at + ": " + found + " buttons");
				shot("pausebar-" + s[0] + "-" + s[2]);
			});
		}
		step(30, () -> { mc.getWindow().setWindowed(1920, 1080); mc.options.guiScale().set(0); mc.resizeDisplay(); });
		String[] opens = {"VantaMenuScreen", "HudEditorScreen", "WardrobeScreen", "FriendsScreen", "ScreenshotsScreen", "AccountScreen"};
		for (int i = 0; i < names.length; i++) {
			String n = names[i], want = opens[i];
			step(12, () -> mc.setScreen(new PauseScreen(true)));
			step(4, () -> { AbstractWidget b = widget(mc, n); if (b != null) mc.screen.mouseClicked(new MouseButtonEvent(b.getX() + b.getWidth() / 2.0, b.getY() + b.getHeight() / 2.0, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); });
			step(8, () -> { String got = mc.screen == null ? "nothing" : mc.screen.getClass().getSimpleName(); if (got.equals(want)) log("game menu: " + n + " opens " + got); else bad("game menu: " + n + " opened " + got); if (n.equals("Account")) shot("pausebar-account"); });
		}
	}
	private static AbstractWidget widget(Minecraft mc, String name) {
		for (var w : mc.screen.children()) if (w instanceof AbstractWidget b && !(b instanceof net.minecraft.client.gui.components.Button) && b.getMessage().getString().equals(name)) return b; // 26.3 has its own Friends button
		return null;
	}

	private static void choose(String id) {
		String f = System.getProperty("vanta.menu");
		if (f == null) { bad("no -Dvanta.menu"); return; }
		try { java.nio.file.Files.writeString(java.nio.file.Path.of(f), "{\"design\":\"" + id + "\"}"); } catch (java.io.IOException e) { bad(e.toString()); }
	}

	/** Resource packs in every main menu, and Reconnect after a server that refuses, at several sizes. */
	private static void reconnect(Minecraft mc, VantaConfig c) {
		for (MainMenu.Style s : MainMenu.STYLES) {
			if (s.id().equals("original")) continue;
			step(20, () -> { c.menuStyle = s.id(); title(); });
			step(8, () -> { shot("packs-" + s.id()); AbstractWidget b = widget(mc, "Resource packs"); if (b == null) { if (s.id().equals("classic")) log("classic has no such button"); else bad(s.id() + ": no Resource packs button"); return; } b.mouseClicked(new MouseButtonEvent(b.getX() + 3, b.getY() + 3, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); });
			step(6, () -> { if (s.id().equals("classic")) return; if (!(mc.screen instanceof net.minecraft.client.gui.screens.packs.PackSelectionScreen)) { bad(s.id() + ": Resource packs opened " + mc.screen); return; } mc.screen.onClose(); });
			step(4, () -> { if (!(mc.screen instanceof TitleScreen)) bad(s.id() + ": packs did not come back to the main menu but to " + mc.screen); });
		}
		var d = new net.minecraft.client.multiplayer.ServerData("Closed", "localhost:1", net.minecraft.client.multiplayer.ServerData.Type.OTHER);
		step(10, () -> { mc.setScreen(new net.minecraft.client.gui.screens.DisconnectedScreen(new TitleScreen(), net.minecraft.network.chat.Component.literal("Nothing joined yet"), net.minecraft.network.chat.Component.literal("-"))); if (button(mc, "Reconnect") != null) bad("Reconnect without any server"); });
		for (int[] s : new int[][]{{1920, 1080, 0}, {1920, 1080, 2}, {1920, 1080, 3}, {854, 480, 0}}) {
			step(30, () -> { mc.getWindow().setWindowed(s[0], s[1]); mc.options.guiScale().set(s[2]); mc.resizeDisplay(); });
			step(100, () -> net.minecraft.client.gui.screens.ConnectScreen.startConnecting(new net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen(new TitleScreen()), mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(d.ip), d, false, null));
			step(6, () -> refused(mc, s[0] + "-" + s[2]));
		}
		step(100, () -> { var b = button(mc, "Reconnect"); if (b == null) return; b.mouseClicked(new MouseButtonEvent(b.getX() + 3, b.getY() + 3, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false); if (mc.screen instanceof net.minecraft.client.gui.screens.ConnectScreen) log("Reconnect tries again"); else bad("Reconnect opened " + mc.screen); });
		step(6, () -> refused(mc, "again"));
		step(4, () -> { mc.getWindow().setWindowed(1920, 1080); mc.options.guiScale().set(0); log(problems + " problems"); log("DONE"); });
		step(0, mc::stop);
	}
	private static net.minecraft.client.gui.components.Button button(Minecraft mc, String name) {
		for (var w : mc.screen.children()) if (w instanceof net.minecraft.client.gui.components.Button b && b.getMessage().getString().equals(name)) return b;
		return null;
	}
	private static void refused(Minecraft mc, String at) {
		shot("reconnect-" + at);
		var a = button(mc, "Back to Server List");
		var b = button(mc, "Reconnect");
		if (a == null || b == null) { bad("disconnected screen " + at + ": " + mc.screen + ", back " + a + ", reconnect " + b); return; }
		int gap = b.getY() - a.getY() - a.getHeight();
		if (gap != 4 || a.getX() != b.getX() || a.getWidth() != b.getWidth() || a.getHeight() != b.getHeight() || b.getY() + b.getHeight() > mc.screen.height) bad("Reconnect at " + at + " is not like the button above: gap " + gap); else log("Reconnect at " + at + " fits");
	}

	/** The same skin packed another way counts as the same one; another picture doesn't. */
	private static void skins() {
		try (var img = new com.mojang.blaze3d.platform.NativeImage(64, 64, true)) {
			for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) img.setPixel(x, y, y < 16 && x < 32 ? 0xFF000000 | x * 7 << 16 | y * 9 : 0);
			java.nio.file.Path f = java.nio.file.Files.createTempFile("vanta", ".png");
			img.writeToFile(f);
			String a = com.vantaclient.skin.SkinStore.look(java.nio.file.Files.readAllBytes(f));
			img.setPixel(2, 2, 0x00123456); // a spot no model shows
			img.setPixel(40, 4, 0x00FFFFFF); // an empty hat pixel
			img.writeToFile(f);
			String b = com.vantaclient.skin.SkinStore.look(java.nio.file.Files.readAllBytes(f));
			img.setPixel(10, 10, 0xFFFFFFFF);
			img.writeToFile(f);
			String d = com.vantaclient.skin.SkinStore.look(java.nio.file.Files.readAllBytes(f));
			java.nio.file.Files.deleteIfExists(f);
			if (a == null || !a.equals(b) || a.equals(d)) bad("skins are compared wrong: " + a + " " + b + " " + d); else log("skins are compared right");
		} catch (Exception e) { bad("skin check: " + e); }
	}

	/** Every button must open something and come back without an error. */
	private static void press(Minecraft mc, MainMenu.Style s) {
		if (!(mc.screen instanceof TitleScreen t)) { bad(s.id() + ": not on the main menu"); return; }
		List<String> seen = new ArrayList<>();
		int n = t.children().size();
		for (int i = 0; i < n; i++) {
			title();
			if (!(mc.screen.children().size() > i && mc.screen.children().get(i) instanceof AbstractWidget w)) continue;
			String name = w.getMessage().getString();
			if (!w.active || name.isBlank() || name.startsWith("Quit") || name.startsWith("Copyright") || name.startsWith("Rejoin") || name.startsWith("Join")) { seen.add(name + " (not pressed" + (w.active ? "" : ", off") + ")"); continue; }
			if (w.getX() < 0 || w.getY() < 0 || w.getX() + w.getWidth() > mc.screen.width || w.getY() + w.getHeight() > mc.screen.height) bad(s.id() + ": " + name + " sticks out of the window");
			var before = mc.screen;
			w.mouseClicked(new MouseButtonEvent(w.getX() + w.getWidth() / 2.0, w.getY() + w.getHeight() / 2.0, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false);
			String to = mc.screen == before ? "nothing" : mc.screen.getClass().getSimpleName();
			seen.add(name + " > " + to);
			if (to.equals("nothing") && !name.isBlank() && !(w instanceof com.vantaclient.screen.AvatarWidget)) bad(s.id() + ": " + name + " does nothing");
		}
		if (s.id().equals("original")) { if (seen.stream().anyMatch(x -> x.startsWith("Mods") || x.startsWith("Vanta") || x.startsWith("Wardrobe")) || seen.stream().noneMatch(x -> x.startsWith("Minecraft Realms"))) bad("the original menu isn't original: " + seen); }
		else if (seen.stream().noneMatch(x -> x.startsWith("Mods"))) bad(s.id() + ": no Mods button");
		log(s.id() + ": " + String.join(" | ", seen));
		title();
	}

	private static void world(Minecraft mc) {
		String name = "vanta-selftest-" + System.currentTimeMillis();
		var data = WorldDataConfiguration.DEFAULT;
		LevelSettings settings = new LevelSettings(name, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data); // one line: the 26.3 build rewrites it
		mc.createWorldOpenFlows().createFreshLevel(name, settings, new WorldOptions(12345L, false, false),
				WorldPresets::createFlatWorldDimensions, mc.screen);
		worldWait = 1;
	}

	private static void cmd(Minecraft mc, String s) { mc.player.connection.sendCommand(s); }

	private static void inWorld(Minecraft mc) {
		if ("typing".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { typing(mc); step(4, () -> { mc.setScreen(null); log(problems + " problems"); log("DONE"); }); step(0, mc::stop); return; }
		if ("pause".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { pauseBar(mc); step(4, () -> { mc.setScreen(null); log(problems + " problems"); log("DONE"); }); step(0, mc::stop); return; }
		log("in world");
		String[] items = {"armor.head with diamond_helmet[damage=200]", "armor.chest with netherite_chestplate[damage=540]", "armor.legs with iron_leggings", "armor.feet with golden_boots[damage=40]", "weapon.offhand with totem_of_undying", "hotbar.0 with diamond_sword[damage=1450]", "hotbar.1 with golden_apple 12", "hotbar.2 with ender_pearl 16", "hotbar.3 with cobblestone 64", "inventory.4 with arrow 40", "inventory.12 with golden_apple 9"};
		for (String i : items) cmd(mc, "item replace entity @s " + i);
		cmd(mc, "time set noon");
		cmd(mc, "gamemode survival");
		cmd(mc, "effect give @s speed 600 1");
		cmd(mc, "effect give @s fire_resistance 90 0");
		for (HudModule m : Hud.MODULES) m.enabled = false;
		String[] first = {"fps", "ping", "armour", "potions", "pinggraph", "compass", "inventory", "heldcount", "cooldowns", "attackbar", "lowdurability", "keystrokes", "cps"};
		String[] second = {"movement", "lookingat", "players", "experience", "angles", "pack", "frametime", "coords", "direction", "framegraph", "clock", "memory", "tps"};
		mc.setScreen(null);
		mc.getToastManager().clear();
		on(first);
		step(40, () -> { mc.getToastManager().clear(); armour(1); });
		step(4, () -> { shot("hud-armour-left"); for (HudModule m : Hud.MODULES) if (m.enabled) log("at " + m.id + " " + m.screenX(mc.getWindow().getGuiScaledWidth(), true) + "," + m.screenY(mc.getWindow().getGuiScaledHeight(), true) + " " + m.width(true) + "x" + m.height(true)); });
		step(20, () -> armour(2));
		step(4, () -> shot("hud-armour-right"));
		step(20, () -> { for (var s : Hud.byId("inventory").settings()) if (s instanceof com.vantaclient.hud.Setting.Bool b && b.key.equals("panel")) b.set(false); });
		step(4, () -> shot("hud-inventory-plain"));
		for (int style = 0; style < 2; style++) {
			int s = style;
			step(20, () -> { option("armour", "place", 2); option("armour", "style", s); option("armour", "vertical", true); option("inventory", "panel", true); });
			step(4, () -> { shot("hud-armour-vertical-" + s); HudModule a = Hud.byId("armour"); if (a.height(true) <= a.width(true)) bad("the vertical armour is " + a.width(true) + "x" + a.height(true)); });
		}
		hudOptions(mc);
		if ("hud".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { typing(mc); step(4, () -> { log(problems + " problems"); log("DONE"); }); step(0, mc::stop); return; }
		step(20, () -> { armour(0); for (HudModule m : Hud.MODULES) m.enabled = false; on(second); });
		step(4, () -> shot("hud-second"));
		step(20, () -> { for (HudModule m : Hud.MODULES) m.enabled = false; Crosshair.enabled = true; Crosshair.look.outline = 1; Crosshair.look.colorMode = Crosshair.WHITE; });
		step(4, () -> shot("cross-white"));
		step(10, () -> { Crosshair.look.colorMode = Crosshair.BLACK; Crosshair.look.outlineColor = 0xB0FFFFFF; });
		step(4, () -> shot("cross-black"));
		step(10, () -> { Crosshair.look.colorMode = Crosshair.INVERTED; Crosshair.look.outline = 0; Crosshair.look.outlineColor = 0xB0000000; });
		step(4, () -> shot("cross-inverted"));
		step(30, () -> { Crosshair.look.colorMode = Crosshair.WHITE; Crosshair.look.outline = 0; for (Crosshair.Preset p : Crosshair.PRESETS) if (p.look().outline != 0 || p.look().colorMode != Crosshair.WHITE) bad(p.name() + " isn't plain white"); mc.setScreen(new VantaMenuScreen(null, VantaMenuScreen.Page.CROSSHAIR)); });
		step(4, () -> shot("page-crosshair"));
		step(20, () -> { mc.options.guiScale().set(4); mc.resizeDisplay(); });
		step(4, () -> shot("page-crosshair-big"));
		step(20, () -> { mc.options.guiScale().set(0); mc.resizeDisplay(); });
		crosshairPage(mc);
		typing(mc);
		input(mc);
		step(30, () -> mc.setScreen(new PauseScreen(true)));
		step(4, () -> shot("pause"));
		pauseBar(mc);
		step(30, () -> { VantaConfig.get().hideClient = true; mc.setScreen(new PauseScreen(true)); });
		step(4, () -> shot("pause-hidden"));
		step(40, () -> { VantaConfig.get().hideClient = false; Crosshair.enabled = false; mc.setScreen(null); log(problems + " problems"); log("DONE"); });
		step(0, mc::stop);
	}

	private static void click(Minecraft mc, String what, int a, int b) {
		if (!(mc.screen instanceof VantaMenuScreen v)) { bad("the Vanta menu is closed"); return; }
		int[] at = v.crosshairAt(what, a, b);
		var e = new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0));
		v.mouseClicked(e, false);
		v.mouseReleased(e);
	}

	private static void drag(Minecraft mc, int a, int b, int a2, int b2) {
		VantaMenuScreen v = (VantaMenuScreen) mc.screen;
		int[] at = v.crosshairAt("grid", a, b), to = v.crosshairAt("grid", a2, b2);
		var button = new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0);
		v.mouseClicked(new MouseButtonEvent(at[0], at[1], button), false);
		var e = new MouseButtonEvent(to[0], to[1], button);
		v.mouseDragged(e, to[0] - at[0], to[1] - at[1]);
		v.mouseReleased(e);
	}

	/** The main menu follows the screen, connecting stays at Minecraft's 60. */
	private static void menuSpeed(Minecraft mc) {
		step(80, MenuTest::title);
		step(4, () -> {
			int hz = Math.max(60, mc.getWindow().getRefreshRate()), limit = mc.getFramerateLimitTracker().getFramerateLimit(), want = mc.isWindowActive() ? Math.min(hz, mc.options.framerateLimit().get()) : 60;
			log("main menu: screen " + hz + " Hz, limit " + limit + ", FPS " + mc.getFps() + ", window in front " + mc.isWindowActive());
			if (limit != want) bad("the main menu's limit is " + limit + " instead of " + want);
			mc.setScreen(new net.minecraft.client.gui.screens.GenericMessageScreen(net.minecraft.network.chat.Component.literal("Connecting")));
			if (mc.getFramerateLimitTracker().getFramerateLimit() != 60) bad("loading screens don't stay at 60");
			title();
		});
	}

	private static int width(int[] rows) { int a = 0, b = 0; for (int i = 0; i < rows.length; i += 4) { a = Math.min(a, rows[i]); b = Math.max(b, rows[i] + rows[i + 2]); } return b - a; }
	private static int drawn() { int n = 0; for (boolean p : Crosshair.look.pixels) if (p) n++; return n; }

	/** The crosshair page with real clicks: choose, draw, undo, clear, reset. */
	private static void crosshairPage(Minecraft mc) {
		step(2, () -> {
			for (int i = 0; i < Crosshair.PRESETS.size(); i++) {
				var p = Crosshair.PRESETS.get(i);
				var d = new Crosshair.Look();
				d.shape = Crosshair.DRAWN;
				d.pixels = Crosshair.toPixels(p.look());
				int[] a = Crosshair.picture(p.look()), b = Crosshair.picture(d);
				if (!java.util.Arrays.equals(a, b)) bad(p.name() + " isn't the same on the board: " + width(b) + " wide instead of " + width(a));
			}
			// a saved drawing from an older version keeps its size, an unused one gets the normal size, codes keep both
			for (boolean used : new boolean[]{true, false}) {
				var o = com.google.gson.JsonParser.parseString("{\"shape\":\"Draw your own\",\"size\":2,\"version\":2,\"enabled\":" + used + "}").getAsJsonObject();
				Crosshair.look = new Crosshair.Look();
				Crosshair.load(o);
				if (Crosshair.look.px != (used ? 2 : 0)) bad("an older drawing, used " + used + ", is now " + Crosshair.look.px);
			}
			Crosshair.look.px = 7;
			if (!Crosshair.fromCode(Crosshair.code()) || Crosshair.look.px != 7) bad("the size doesn't survive a code");
			Crosshair.look.shape = Crosshair.DRAWN;
			var one = "0".repeat(16) + "1" + "0".repeat(208); // from an older version: one square, now four quarters
			Crosshair.load(com.google.gson.JsonParser.parseString("{\"shape\":\"Draw your own\",\"version\":2,\"pixels\":\"" + one + "\"}").getAsJsonObject());
			if (drawn() != 4 || !Crosshair.look.pixels[2 * Crosshair.FINE + 2]) bad("an older drawing comes back with " + drawn() + " quarters");
			Crosshair.look.pixels[5] = true;
			boolean[] was = Crosshair.look.pixels.clone();
			if (!Crosshair.fromCode(Crosshair.code()) || !java.util.Arrays.equals(was, Crosshair.look.pixels)) bad("quarter pixels don't survive a code");
			int most = 0;
			Modes.forgetMenu();
			for (int i = 0; i < 9; i++) most = Modes.reachable(240, 240);
			if (most != 240) bad("a fast card gets " + most + " in the menu");
			for (int i = 0; i < 3; i++) most = Modes.reachable(130, 240);
			if (most != 100) bad("a card that reaches 130 gets " + most + " in the menu");
			for (int i = 0; i < 5; i++) most = Modes.reachable(40, 240);
			if (most != 60) bad("a slow card gets " + most + " in the menu");
			int full = 0;
			for (int i = 0; i < 300; i++) if ((most = Modes.reachable(Math.min(most, 100), 240)) == 240) full++;
			if (full > 25) bad("a slow card tries full speed for " + full + " of 300 seconds");
			for (int i = 0; i < 400; i++) most = Modes.reachable(most, 240);
			if (most != 240) bad("a card that is fast again stays at " + most);
			Modes.forgetMenu();
		});
		for (int scale : new int[]{2, 3, 4}) {
			step(6, () -> { mc.options.guiScale().set(scale); mc.resizeDisplay(); Crosshair.look = new Crosshair.Look(); Crosshair.enabled = false; Crosshair.forgetOriginal(); });
			step(4, () -> { int gui = (int) mc.getWindow().getGuiScale(); if (Crosshair.look.pixel() != gui) bad("a pixel is " + Crosshair.look.pixel() + " wide at GUI scale " + gui); click(mc, "draw", 0, 0); click(mc, "tile", 1, 0); });
			step(4, () -> shot("page-crosshair-scale" + scale));
		}
		step(6, () -> { mc.options.guiScale().set(0); mc.resizeDisplay(); click(mc, "choose", 0, 0); });
		step(10, () -> { Crosshair.look = new Crosshair.Look(); Crosshair.enabled = false; Crosshair.forgetOriginal(); });
		step(4, () -> shot("page-crosshair-original"));
		step(4, () -> { click(mc, "tile", 4, 0); if (!Crosshair.active() || Crosshair.look.shape != 2) bad("a ready-made crosshair isn't used after a click"); });
		step(4, () -> shot("page-crosshair-circle"));
		step(4, () -> { click(mc, "draw", 0, 0); if (Crosshair.look.shape != 2) bad("an empty sheet is used as the crosshair"); });
		step(4, () -> shot("page-crosshair-draw-empty"));
		step(4, () -> { click(mc, "grid", 7, 3); if (drawn() != 4 || !Crosshair.look.pixels[6 * Crosshair.FINE + 14] || Crosshair.look.shape != Crosshair.DRAWN) bad("one click draws " + drawn() + " squares"); });
		step(4, () -> { drag(mc, 2, 5, 9, 12); if (drawn() != 36) bad("a stroke over 8 squares leaves " + drawn() + " instead of 36"); });
		step(4, () -> { click(mc, "brush", 1, 0); click(mc, "fine", 20, 3); click(mc, "fine", 21, 4); if (drawn() != 38) bad("two quarter pixels: " + drawn() + " instead of 38"); });
		step(4, () -> shot("page-crosshair-draw-fine"));
		step(4, () -> { click(mc, "undo", 0, 0); click(mc, "undo", 0, 0); click(mc, "brush", 0, 0); if (drawn() != 36) bad("Undo of quarter pixels leaves " + drawn()); });
		step(4, () -> shot("page-crosshair-draw"));
		step(4, () -> { click(mc, "undo", 0, 0); if (drawn() != 4) bad("Undo leaves " + drawn() + " squares"); });
		step(4, () -> { click(mc, "eraser", 0, 0); click(mc, "grid", 7, 3); if (drawn() != 0 || !Crosshair.active() || Crosshair.look.shape == Crosshair.DRAWN) bad("an erased drawing leaves no crosshair"); click(mc, "pencil", 0, 0); });
		for (int i = 0; i < Crosshair.PRESETS.size(); i++) {
			int n = i;
			step(3, () -> { click(mc, "tile", n, 0); if (drawn() == 0) bad("nothing to draw on from " + Crosshair.PRESETS.get(n).name()); });
			if (i == 4 || i == 6 || i == 7) step(3, () -> shot("page-crosshair-from-" + Crosshair.PRESETS.get(n).name().toLowerCase()));
		}
		step(4, () -> { String code = Crosshair.code(); int n = drawn(); if (!Crosshair.fromCode(code) || drawn() != n) bad("a drawing doesn't survive its code"); });
		step(4, () -> { int n = drawn(); click(mc, "reset", 0, 0); if (Crosshair.active()) bad("Reset to original keeps your crosshair"); if (drawn() != n) bad("Reset to original throws the drawing away"); });
		step(4, () -> shot("page-crosshair-reset"));
		step(4, () -> { click(mc, "reset", 0, 0); if (!Crosshair.active() || Crosshair.look.shape != Crosshair.DRAWN) bad("Undo reset doesn't bring it back"); });
		step(4, () -> { mc.options.guiScale().set(4); mc.resizeDisplay(); });
		step(10, () -> shot("page-crosshair-draw-big"));
		step(4, () -> { mc.options.guiScale().set(0); mc.resizeDisplay(); });
		step(10, () -> { click(mc, "clear", 0, 0); if (drawn() != 0) bad("Clear leaves something"); click(mc, "choose", 0, 0); log("the crosshair page works"); });
		step(4, () -> { // someone who already had one of their own gets that one back, also after a restart
			Crosshair.look = new Crosshair.Look(); Crosshair.look.gap = 9; Crosshair.enabled = true; Crosshair.forgetOriginal();
			click(mc, "tile", 3, 0);
			var saved = Crosshair.save();
			Crosshair.look = new Crosshair.Look(); Crosshair.forgetOriginal();
			Crosshair.load(saved);
			if (Crosshair.look.shape != 5) bad("the crosshair isn't saved");
			click(mc, "tile", 8, 0);
			if (Crosshair.active()) bad("Minecraft's own crosshair can't be chosen");
			click(mc, "reset", 0, 0);
			if (!Crosshair.active() || Crosshair.look.shape != 0 || Crosshair.look.gap != 9) bad("Reset to original doesn't bring your first crosshair back");
			Crosshair.look = new Crosshair.Look(); Crosshair.enabled = false; Crosshair.forgetOriginal();
		});
	}

	/** Right Shift and mouse clicks through Minecraft's own handlers (their numbers differ between versions). */
	private static void input(Minecraft mc) {
		step(20, () -> { mc.setScreen(null); for (HudModule m : Hud.MODULES) m.enabled = false; });
		step(10, () -> key(mc, InputConstants.KEY_RSHIFT, 1));
		step(4, () -> key(mc, InputConstants.KEY_RSHIFT, InputConstants.REPEAT));
		step(4, () -> {
			if (!(mc.screen instanceof VantaMenuScreen v)) { bad("Right Shift doesn't open the menu (or holding it closes it)"); return; }
			int[] at = v.firstSwitch();
			v.mouseClicked(new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false);
			long on = Hud.MODULES.stream().filter(m -> m.enabled).count();
			if (on != 1) bad("a click on a module's switch does nothing"); else log("Right Shift opens the menu, the switch works");
		});
		step(10, () -> key(mc, InputConstants.KEY_RSHIFT, 1));
		step(4, () -> { if (mc.screen != null) bad("Right Shift doesn't close the menu"); });
		step(2, () -> {
			mouse(mc, InputConstants.MOUSE_BUTTON_LEFT);
			mouse(mc, InputConstants.MOUSE_BUTTON_RIGHT);
			if (Hud.cps(0) != 1 || Hud.cps(1) != 1) bad("clicks per second count " + Hud.cps(0) + " | " + Hud.cps(1) + " instead of 1 | 1"); else log("clicks are counted right");
		});
		step(10, () -> { for (HudModule m : Hud.MODULES) m.enabled = false; mc.setScreen(null); });
	}

	private static void key(Minecraft mc, int key, int action) { String e = Press.key(mc, key, action); if (e != null) bad(e); }
	private static void mouse(Minecraft mc, int button) { String e = Press.mouse(mc, button, 1); if (e == null) e = Press.mouse(mc, button, 0); if (e != null) bad(e); }

	private static void on(String... ids) {
		for (String id : ids) {
			HudModule m = Hud.byId(id);
			if (m == null) bad("missing module " + id);
			else if (!m.enabled) Hud.toggle(m);
		}
	}

	private static void armour(int place) {
		if (Hud.byId("armour") instanceof WidgetModules.Armour a) a.putAt(place);
	}
}
