package com.vantaclient.dev;

import com.vantaclient.VantaClient;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.VanillaElement;
import com.vantaclient.screen.HudEditorScreen;
import com.vantaclient.screen.VantaMenuScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;

import java.io.File;

/**
 * Developer self-test, only active with -Dvanta.selftest=screens (the launcher's
 * "ingame" self-test suite passes it; normal launches never do). Creates a throwaway flat
 * world, turns on a set of HUD modules, opens the Vanta menu and the HUD editor, saves a
 * screenshot of each into screenshots/, then quits. Log lines start with "Vanta selftest:".
 */
public final class SelfTest {
	public static final boolean ACTIVE = "screens".equals(System.getProperty("vanta.selftest"));
	private static int benchWait;
	private static int step, wait;

	private SelfTest() {}

	private static long joinedAt;
	private static int joinTries;
	private static boolean loggedEarly;
	private static void log(String m) { VantaClient.LOG.info("Vanta selftest: {}", m); }

	private static void shot(Minecraft mc, String name) {
		Screenshot.grab(mc.gameDirectory, "vanta-selftest-" + name + ".png", mc.getMainRenderTarget(), 1,
				c -> log("screenshot " + name + " -> " + c.getString()));
	}

	private static long benchT0, benchF0;
	private static final double[] benchMs = new double[3];

	public static void tick(Minecraft mc) {
		if (wait > 0) { wait--; return; }
		try {
			switch (step) {
				case 0 -> {
					if (mc.screen instanceof TitleScreen && mc.getOverlay() == null) {
						step = System.getProperty("vanta.selftest.server") != null ? 500 : 100;
						wait = 60;
					}
				}
				// ---- server ping test (dev only: -Dvanta.selftest.server=host:port) ----
				case 500 -> {
					String addr = System.getProperty("vanta.selftest.server");
					for (var m : com.vantaclient.hud.Hud.MODULES) if (m.id.equals("ping")) m.enabled = true;
					log("joining " + addr + " for the ping test");
					net.minecraft.client.gui.screens.ConnectScreen.startConnecting(mc.screen, mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(addr),
							new net.minecraft.client.multiplayer.ServerData("Vanta ping test", addr, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false, null);
					step = 501; wait = 20;
				}
				case 501 -> {
					if (mc.player != null && mc.getConnection() != null) { joinedAt = System.currentTimeMillis(); step = 502; }
					else if (++joinTries > 1200) { log("ping test: could not join"); step = 8; }
				}
				case 502 -> {
					long t = System.currentTimeMillis() - joinedAt;
					if (t >= 1500 && !loggedEarly) {
						loggedEarly = true;
						var info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
						log("ping after 1.5 s: live " + com.vantaclient.hud.Stats.livePing() + " ms, player list " + (info == null ? "?" : info.getLatency()) + " ms");
					}
					if (t >= 6000) {
						var info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
						log("ping after 6 s: live " + com.vantaclient.hud.Stats.livePing() + " ms, player list " + (info == null ? "?" : info.getLatency()) + " ms");
						shot(mc, "ping");
						step = 503; wait = 10;
					}
				}
				case 503 -> { mc.stop(); step = 9999; }
				case 100 -> { shot(mc, "title"); com.vantaclient.screen.AvatarWidget.testYaw = 150f; step = 101; wait = 5; }
				case 101 -> { mc.setScreen(new com.vantaclient.screen.WardrobeScreen(mc.screen)); step = 102; wait = 30; }
				case 102 -> {
					if (mc.screen instanceof com.vantaclient.screen.WardrobeScreen w) w.selectForTest(0);
					step = 105; wait = 10;
				}
				case 105 -> { shot(mc, "wardrobe"); step = 106; wait = 5; }
				case 106 -> {
					if (mc.screen instanceof com.vantaclient.screen.WardrobeScreen w) w.showCapesForTest(-1);
					step = 107; wait = 40;
				}
				case 107 -> { shot(mc, "wardrobe-capes"); mc.setScreen(new com.vantaclient.screen.FriendsScreen(new TitleScreen())); step = 108; wait = 80; }
				case 108 -> { shot(mc, "friends"); mc.setScreen(new com.vantaclient.screen.AccountScreen(new TitleScreen())); step = 109; wait = 40; }
				case 109 -> { shot(mc, "account"); mc.setScreen(new VantaMenuScreen(new TitleScreen())); step = 110; wait = 30; }
				case 110 -> { shot(mc, "menu-title"); step = 111; wait = 5; }
				case 111 -> {
					// in-game account switch (the launcher normally supplies a real signed-in account)
					com.vantaclient.online.Accounts.apply(mc, new net.minecraft.client.User("VantaSwitched", java.util.UUID.fromString("11111111-2222-3333-4444-555555555555"), "0", java.util.Optional.empty(), java.util.Optional.empty()));
					log("account now " + mc.getUser().getName() + " / " + mc.getGameProfile().name());
					mc.setScreen(new com.vantaclient.screen.AccountScreen(new TitleScreen()));
					step = 112; wait = 40;
				}
				case 112 -> { shot(mc, "account-switched"); mc.setScreen(new com.vantaclient.screen.ScreenshotsScreen(new TitleScreen())); step = 113; wait = 60; }
				case 113 -> { shot(mc, "screenshots"); if (mc.screen instanceof com.vantaclient.screen.ScreenshotsScreen s) s.openForTest(0); step = 114; wait = 60; }
				case 114 -> { shot(mc, "screenshots-view"); step = 103; wait = 5; }
				case 103 -> { mc.setScreen(new TitleScreen()); step = 119; wait = 20; }
				// the 30-second benchmark started from the title screen: it must open its own world and finish
				case 119 -> { log("benchmark: starting from the title screen"); com.vantaclient.perf.Benchmark.startAnywhere(mc); benchWait = 0; step = 120; }
				case 120 -> {
					// done = back on the Performance page, out of the benchmark's world
					if (com.vantaclient.perf.Benchmark.lastResult != null && mc.player == null && mc.screen instanceof VantaMenuScreen) {
						log("benchmark result: " + com.vantaclient.perf.Benchmark.lastResult);
						log("benchmark world deleted: " + !mc.getLevelSource().levelExists("Vanta Benchmark"));
						step = 121; wait = 20;
					} else if (++benchWait > 20 * 240) { log("benchmark: FAILED (not back on the menu after 4 minutes)"); step = 104; }
				}
				case 121 -> { shot(mc, "benchmark"); mc.setScreen(new TitleScreen()); step = 104; wait = 20; }
				case 104 -> {
					if (mc.screen instanceof TitleScreen) {
						log("title screen reached, creating a flat test world");
						String name = "vanta-selftest-" + System.currentTimeMillis();
						var data = WorldDataConfiguration.DEFAULT;
						LevelSettings settings = new LevelSettings(name, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data); // one line: the 26.3 build rewrites it
						mc.createWorldOpenFlows().createFreshLevel(name, settings, new WorldOptions(12345L, false, false),
								WorldPresets::createFlatWorldDimensions, mc.screen);
						step = 1;
					}
				}
				case 1 -> {
					if (mc.player != null && mc.level != null && mc.screen == null) {
						log("in world as " + mc.player.getName().getString());
						for (String id : new String[]{"fps", "coords", "direction", "keystrokes", "cps", "armour", "potions", "clock", "biome", "ping", "memory", "tps", "light"}) {
							HudModule m = Hud.byId(id);
							if (m != null) m.enabled = true;
							else log("missing module " + id);
						}
						mc.player.connection.sendCommand("effect give @s minecraft:speed 600 1");
						mc.player.connection.sendCommand("effect give @s minecraft:night_vision 600 0");
						mc.player.connection.sendCommand("item replace entity @s armor.head with minecraft:diamond_helmet");
						mc.player.connection.sendCommand("item replace entity @s armor.chest with minecraft:iron_chestplate");
						mc.player.connection.sendCommand("time set noon");
						mc.options.hideGui = false;
						// benchmark: uncapped, no vsync; first every Vanta module off, then on
						mc.options.framerateLimit().set(260);
						mc.options.enableVsync().set(false);
						for (HudModule m : Hud.MODULES) m.enabled = false;
						step = 200;
						wait = 400;
					}
				}
				// in turns, twice (chunk loading and the OS change FPS over time): off, full HUD, HUD without boxes
				case 200, 201, 202, 203, 204, 205, 206 -> {
					int k = step - 200;
					if (k > 0) {
						double ms = (System.nanoTime() - benchT0) / 1e6 / Math.max(1, benchF0 == 0 ? 1 : Hud.renderFramesAll - benchF0);
						benchMs[(k - 1) % 3] += ms / 2;
					}
					String[] ids = {"fps", "coords", "direction", "keystrokes", "cps", "armour", "potions", "clock", "biome", "ping", "memory", "tps", "light"};
					int variant = k % 3; // 0 off, 1 full, 2 no boxes
					for (String id : ids) {
						HudModule m = Hud.byId(id);
						m.enabled = variant != 0;
						m.background = variant != 2;
					}
					benchT0 = System.nanoTime();
					benchF0 = Hud.renderFramesAll;
					step++;
					wait = 100;
					if (step == 207) {
						log(String.format("BENCH frame time: HUD off %.3f ms | 13 modules %.3f ms | without boxes %.3f ms", benchMs[0], benchMs[1], benchMs[2]));
						mc.options.framerateLimit().set(120);
						for (String id : ids) Hud.byId(id).enabled = true;
						step = 2;
						wait = 5;
					}
				}
				case 2 -> {
					// customised text: CPS shows only the value, FPS uses Minecraft's font and a plain label
					Hud.byId("cps").format = "{value}";
					Hud.byId("fps").vantaFont = false;
					Hud.byId("ping").colourLabel = false;
					step = 21; wait = 10;
				}
				case 21 -> { shot(mc, "hud"); step = 3; wait = 5; }
				case 3 -> { mc.setScreen(new VantaMenuScreen()); step = 4; wait = 30; }
				case 4 -> { shot(mc, "menu"); step = 41; wait = 5; }
				case 41 -> {
					if (mc.screen instanceof VantaMenuScreen v) v.searchForTest("time");
					step = 42; wait = 10;
				}
				case 42 -> { shot(mc, "menu-search");
					// the old Extreme setup's look must be undone by Restore visuals
					mc.options.ambientOcclusion().set(false); mc.options.mipmapLevels().set(0); mc.options.entityDistanceScaling().set(0.75); mc.options.cutoutLeaves().set(false);
					boolean was = com.vantaclient.perf.Visuals.changed(mc);
					com.vantaclient.perf.Visuals.restore(mc);
					com.vantaclient.VantaClient.LOG.info("Vanta selftest: restore visuals: before changed={}, after changed={}", was, com.vantaclient.perf.Visuals.changed(mc));
					// switching modes must really change things: High FPS turns clouds/particles/shadows off, Lowest latency puts them back
					mc.options.cloudStatus().set(net.minecraft.client.CloudStatus.FANCY); mc.options.particles().set(net.minecraft.server.level.ParticleStatus.ALL); mc.options.entityShadows().set(true);
					com.vantaclient.perf.Modes.highFps(mc);
					String inHigh = mc.options.cloudStatus().get() + "/" + mc.options.particles().get() + "/" + mc.options.entityShadows().get() + "/" + mc.options.framerateLimit().get();
					com.vantaclient.perf.Modes.steady(mc);
					String inSteady = mc.options.cloudStatus().get() + "/" + mc.options.particles().get() + "/" + mc.options.entityShadows().get() + "/" + mc.options.framerateLimit().get();
					com.vantaclient.perf.Modes.lowestLatency(mc);
					String inLat = mc.options.cloudStatus().get() + "/" + mc.options.particles().get() + "/" + mc.options.entityShadows().get() + "/" + mc.options.framerateLimit().get();
					com.vantaclient.VantaClient.LOG.info("Vanta selftest: modes: high={} steady={} latency={}", inHigh, inSteady, inLat);
					// pick "Lowest latency" the way a click does; the screenshot must show it selected
					mc.options.framerateLimit().set(260); mc.options.enableVsync().set(false);
					com.vantaclient.config.VantaConfig.get().perfPreset = "latency";
					mc.setScreen(new VantaMenuScreen(null, VantaMenuScreen.Page.PERFORMANCE)); step = 43; wait = 30; }
				case 43 -> { shot(mc, "menu-performance"); step = 5; wait = 5; }
				case 5 -> {
					VanillaElement.HOTBAR.scale = 0.85f;
					mc.setScreen(HudEditorScreen.forTest(Hud.byId("keystrokes")));
					step = 6;
					wait = 30;
				}
				case 6 -> { shot(mc, "editor"); mc.setScreen(new net.minecraft.client.gui.screens.options.OptionsScreen(new net.minecraft.client.gui.screens.PauseScreen(true), mc.options)); step = 64; wait = 30; }
				case 64 -> { shot(mc, "options"); step = 60; wait = 5; }
				case 60 -> { mc.setScreen(new net.minecraft.client.gui.screens.PauseScreen(true)); step = 61; wait = 30; }
				case 61 -> { shot(mc, "pause"); step = 62; wait = 5; }
				case 62 -> {
					// single player hides the tab list unless a list objective is shown
					mc.options.pauseOnLostFocus = false;
					mc.setScreen(null);
					mc.player.connection.sendCommand("scoreboard objectives add vantatab dummy");
					mc.player.connection.sendCommand("scoreboard objectives setdisplay list vantatab");
					mc.options.keyPlayerList.setDown(true);
					step = 63; wait = 30;
				}
				case 63 -> { if (mc.screen != null) mc.setScreen(null); shot(mc, "tab"); mc.options.keyPlayerList.setDown(false); step = 7; wait = 5; }
				case 7 -> {
					mc.setScreen(null);
					VanillaElement.HOTBAR.reset();
					log("DONE");
					step = 8;
					wait = 40;
				}
				case 8 -> { step = 9; mc.stop(); }
				default -> {}
			}
		} catch (Exception e) {
			log("FAILED at step " + step + ": " + e);
			VantaClient.LOG.error("Vanta selftest failure", e);
			step = 7;
		}
	}
}
