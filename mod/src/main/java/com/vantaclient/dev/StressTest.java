package com.vantaclient.dev;

import com.vantaclient.VantaClient;
import com.vantaclient.perf.IndirectDraws;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;
import org.lwjgl.opengl.GL11C;

import java.util.Random;

/**
 * Developer test (-Dvanta.selftest=stress): does the things that upset graphics drivers, one after
 * the other, for VANTA_STRESS_S seconds. A driver that can't take it ends the game, and the test with it.
 */
public final class StressTest {
	public static final boolean ACTIVE = "stress".equals(System.getProperty("vanta.selftest"));
	private static final String[] ACTIONS = {"teleport", "chunks", "distance", "window", "nether", "screens", "resources", "shaders", "teleport", "world"};
	private static final Random random = new Random(7);
	private static int wait = 80, turn, problems, worlds;
	private static boolean leaving;
	private static long start;

	private StressTest() {}

	private static void log(String m) { VantaClient.LOG.info("Vanta selftest: {}", m); }

	public static void tick(Minecraft mc) {
		if (wait-- > 0) return;
		wait = 10;
		if (mc.getOverlay() != null) return;
		if (mc.level == null) {
			if (mc.screen instanceof TitleScreen) { newWorld(mc); wait = 60; }
			return;
		}
		if (mc.player == null) return;
		leaving = false;
		if (start == 0) {
			start = System.currentTimeMillis();
			mc.options.pauseOnLostFocus = false;
			log("indirect draws " + (IndirectDraws.enabled ? "on" : "OFF"));
			cmd(mc, "gamemode spectator");
		}
		String s = System.getenv("VANTA_STRESS_S");
		if (System.currentTimeMillis() - start > 1000L * (s == null ? 150 : Integer.parseInt(s))) {
			log("stress: " + turn + " actions in " + worlds + " worlds");
			log("driver answers that were wrong: " + com.vantaclient.perf.DriverAnswers.wrong);
			log(problems + " problems");
			log("DONE");
			wait = Integer.MAX_VALUE;
			mc.stop(); // the way a player closes it
			return;
		}
		int e = openGlError();
		if (e != 0) { problems++; log("PROBLEM OpenGL error " + e + " after " + ACTIONS[Math.floorMod(turn - 1, ACTIONS.length)]); }
		String a = ACTIONS[turn++ % ACTIONS.length];
		log("stress " + turn + ": " + a);
		try {
			act(mc, a);
		} catch (Throwable t) {
			problems++;
			log("PROBLEM " + a + ": " + t);
		}
	}

	private static void act(Minecraft mc, String a) {
		wait = 40;
		switch (a) {
			case "teleport" -> cmd(mc, "tp @s " + (random.nextInt(8000) - 4000) + " 110 " + (random.nextInt(8000) - 4000) + " " + random.nextInt(360) + " 25");
			case "chunks" -> { mc.levelRenderer.allChanged(); }
			case "distance" -> mc.options.renderDistance().set(new int[]{6, 24, 12, 16}[random.nextInt(4)]);
			case "window" -> { int w = 640 + random.nextInt(1000); mc.getWindow().setWindowed(w, 360 + random.nextInt(500)); }
			case "nether" -> cmd(mc, "execute in minecraft:" + (random.nextBoolean() ? "the_nether" : "the_end") + " run tp @s 0 90 0");
			case "screens" -> { if (random.nextInt(3) > 0 || !map(mc)) mc.setScreen(random.nextBoolean() ? new InventoryScreen(mc.player) : new PauseScreen(true)); }
			case "resources" -> { mc.setScreen(null); mc.reloadResourcePacks(); wait = 60; }
			case "shaders" -> { shaders(); wait = 60; }
			case "world" -> { if (!leaving) { leaving = true; com.vantaclient.compat.World.leave(mc, Component.literal("Vanta selftest")); mc.setScreen(new TitleScreen()); } }
		}
	}

	/** 0 with Vulkan: there is no OpenGL to ask then. */
	private static int openGlError() {
		if (!com.vantaclient.perf.Boost.OPENGL) return 0;
		try {
			org.lwjgl.opengl.GL.getCapabilities();
			return GL11C.glGetError();
		} catch (IllegalStateException e) {
			return 0;
		}
	}

	/** Presses the key of Xaero's World Map, if it is there. */
	private static boolean map(Minecraft mc) {
		for (net.minecraft.client.KeyMapping k : mc.options.keyMappings)
			if (k.getName().equals("gui.xaero_open_map")) {
				mc.setScreen(null);
				net.minecraft.client.KeyMapping.click(k.getDefaultKey());
				log("world map key pressed");
				return true;
			}
		return false;
	}

	private static void shaders() {
		try {
			Object api = Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("getInstance").invoke(null);
			Object config = Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("getConfig").invoke(api);
			Class<?> c = Class.forName("net.irisshaders.iris.api.v0.IrisApiConfig");
			boolean on = (boolean) c.getMethod("areShadersEnabled").invoke(config);
			c.getMethod("setShadersEnabledAndApply", boolean.class).invoke(config, !on);
			log("shaders " + (!on ? "on" : "off") + ", in use: " + Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("isShaderPackInUse").invoke(api));
		} catch (ClassNotFoundException e) {
			log("no Iris here");
		} catch (ReflectiveOperationException e) {
			problems++;
			log("PROBLEM shaders: " + e);
		}
	}

	private static void newWorld(Minecraft mc) {
		String name = "vanta-stress-" + System.currentTimeMillis();
		var data = WorldDataConfiguration.DEFAULT;
		LevelSettings settings = new LevelSettings(name, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data); // one line: the 26.3 build rewrites it
		mc.createWorldOpenFlows().createFreshLevel(name, settings, new WorldOptions(random.nextLong(), true, false),
				WorldPresets::createNormalWorldDimensions, mc.screen);
		worlds++;
	}

	private static void cmd(Minecraft mc, String s) { mc.player.connection.sendCommand(s); }
}
