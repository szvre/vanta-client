package com.vantaclient.dev;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.hud.Crosshair;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.modules.WidgetModules;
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

	private static void plan(Minecraft mc) {
		VantaConfig c = VantaConfig.get();
		mc.options.pauseOnLostFocus = false;
		mc.options.tutorialStep = net.minecraft.client.tutorial.TutorialSteps.NONE;
		skins();
		if ("accounts".equals(System.getenv("VANTA_SELFTEST_ONLY"))) { step(45, () -> { c.menuStyle = "rail"; title(); }); step(4, () -> shot("main-rail")); accountList(mc, c); step(4, () -> { log(problems + " problems"); log("DONE"); }); return; }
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
		step(10, () -> { if (mc.screen instanceof com.vantaclient.screen.AccountScreen a) a.showForTest(com.google.gson.JsonParser.parseString(("{'accounts':[{'id':'1','name':'Flamefrags03942'},{'id':'2','name':'ullc','needsReauth':true},{'id':'" + mc.getUser().getProfileId() + "','name':'VantaSelfTest'},{'id':'4','name':'SixteenLetters16'}]}").replace('\'', '"')).getAsJsonObject(), "4"); else bad("no account menu"); });
		step(4, () -> shot("account-list"));
	}

	private static void choose(String id) {
		String f = System.getProperty("vanta.menu");
		if (f == null) { bad("no -Dvanta.menu"); return; }
		try { java.nio.file.Files.writeString(java.nio.file.Path.of(f), "{\"design\":\"" + id + "\"}"); } catch (java.io.IOException e) { bad(e.toString()); }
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
		step(20, () -> { for (var s : Hud.byId("inventory").settings()) if (s instanceof com.vantaclient.hud.Setting.Bool b && b.key.equals("slots")) b.set(true); });
		step(4, () -> shot("hud-inventory-boxes"));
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
		step(20, () -> { mc.options.guiScale().set(0); mc.resizeDisplay(); Crosshair.look.shape = Crosshair.DRAWN; });
		step(4, () -> shot("page-crosshair-draw"));
		step(30, () -> { Crosshair.look.shape = 0; mc.setScreen(new VantaMenuScreen(null, VantaMenuScreen.Page.HUD)); });
		step(4, () -> shot("page-hud"));
		input(mc);
		step(30, () -> mc.setScreen(new PauseScreen(true)));
		step(4, () -> shot("pause"));
		step(30, () -> { VantaConfig.get().hideClient = true; mc.setScreen(new PauseScreen(true)); });
		step(4, () -> shot("pause-hidden"));
		step(40, () -> { VantaConfig.get().hideClient = false; Crosshair.enabled = false; mc.setScreen(null); log(problems + " problems"); log("DONE"); });
		step(0, mc::stop);
	}

	/** Right Shift and mouse clicks through Minecraft's own handlers (their numbers differ between versions). */
	private static void input(Minecraft mc) {
		step(20, () -> { mc.setScreen(null); for (HudModule m : Hud.MODULES) m.enabled = false; });
		step(10, () -> send(mc.keyboardHandler, new KeyEvent(InputConstants.KEY_RSHIFT, 0, 0)));
		step(4, () -> hold(mc.keyboardHandler, new KeyEvent(InputConstants.KEY_RSHIFT, 0, 0)));
		step(4, () -> {
			if (!(mc.screen instanceof VantaMenuScreen v)) { bad("Right Shift doesn't open the menu (or holding it closes it)"); return; }
			int[] at = v.firstSwitch();
			v.mouseClicked(new MouseButtonEvent(at[0], at[1], new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0)), false);
			long on = Hud.MODULES.stream().filter(m -> m.enabled).count();
			if (on != 1) bad("a click on a module's switch does nothing"); else log("Right Shift opens the menu, the switch works");
		});
		step(10, () -> send(mc.keyboardHandler, new KeyEvent(InputConstants.KEY_RSHIFT, 0, 0)));
		step(4, () -> { if (mc.screen != null) bad("Right Shift doesn't close the menu"); });
		step(2, () -> {
			send(mc.mouseHandler, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_LEFT, 0));
			send(mc.mouseHandler, new MouseButtonInfo(InputConstants.MOUSE_BUTTON_RIGHT, 0));
			if (Hud.cps(0) != 1 || Hud.cps(1) != 1) bad("clicks per second count " + Hud.cps(0) + " | " + Hud.cps(1) + " instead of 1 | 1"); else log("clicks are counted right");
		});
		step(10, () -> { for (HudModule m : Hud.MODULES) m.enabled = false; mc.setScreen(null); });
	}

	/** A press as Windows reports it: the handler's method taking (window, action, key) or (window, button, action). */
	private static void send(Object handler, Object what) { send(handler, what, 1); }
	private static void hold(Object handler, KeyEvent what) { send(handler, what, InputConstants.REPEAT); }
	private static void send(Object handler, Object what, int action) {
		boolean key = what instanceof KeyEvent;
		for (var m : handler.getClass().getDeclaredMethods()) {
			Class<?>[] p = m.getParameterTypes();
			if (p.length != 3 || p[0] != long.class || p[key ? 2 : 1] != what.getClass() || p[key ? 1 : 2] != int.class) continue;
			m.setAccessible(true);
			long w = Minecraft.getInstance().getWindow().handle();
			try {
				if (key) m.invoke(handler, w, action, what);
				else { m.invoke(handler, w, what, 1); m.invoke(handler, w, what, 0); }
			} catch (ReflectiveOperationException e) { bad("input: " + e.getCause()); }
			return;
		}
		bad("no input method in " + handler.getClass());
	}

	private static void on(String[] ids) {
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
