package com.vantaclient.dev;

import com.vantaclient.VantaClient;
import com.vantaclient.util.TitleBar;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;

/**
 * Developer test (-Dvanta.selftest=minimise): does the FPS come back after the game was minimised and opened again?
 * Stands still in a new world, minimises and restores the real window a few times and writes down the FPS each time.
 */
public final class MinimiseTest {
	public static final boolean ACTIVE = "minimise".equals(System.getProperty("vanta.selftest"));
	private static final int TIMES = Integer.getInteger("vanta.minimise.times", 6), WARM = Integer.getInteger("vanta.minimise.warm", 25);
	private static final double AWAY = Double.parseDouble(System.getProperty("vanta.minimise.away", "2.5"));
	private static int phase, round, frames;
	private static long since, frameStart;
	private static double first;

	private MinimiseTest() {}

	private static void log(String m) { VantaClient.LOG.info("Vanta selftest: {}", m); }

	/** Every frame. */
	public static void frame() { frames++; }

	private static boolean after(double seconds) { return System.nanoTime() - since > seconds * 1e9; }
	private static void next(int p) { phase = p; since = System.nanoTime(); }

	public static void tick(Minecraft mc) {
		if (mc.getOverlay() != null) return;
		if (mc.level == null) {
			if (since == 0) since = System.nanoTime();
			if (phase != 0) return;
			if (mc.screen instanceof TitleScreen) { next(1); world(mc); }
			else if (after(6)) { log("another screen first: " + (mc.screen == null ? null : mc.screen.getClass().getName())); mc.setScreen(new TitleScreen()); }
			return;
		}
		if (mc.player == null) return;
		switch (phase) {
			case 1 -> { mc.player.connection.sendCommand("gamemode spectator"); mc.player.connection.sendCommand("time set noon"); next(2); }
			case 2 -> { if (after(3)) { mc.player.connection.sendCommand("tp @s 0 110 0 45 20"); next(3); } }
			case 3 -> { if (after(WARM)) { mc.setScreen(null); start(); next(4); } }
			case 4 -> { if (after(6)) {
				double fps = frames / ((System.nanoTime() - frameStart) / 1e9);
				if (first == 0) first = fps;
				var w = mc.getWindow();
				log(String.format(java.util.Locale.ROOT, "minimised %d times: %.0f FPS (%.0f %%), %dx%d, active %b, minimised %b, limit %d, %d MB", round, fps, fps / first * 100, w.getWidth(), w.getHeight(), mc.isWindowActive(), w.isIconified(), mc.getFramerateLimitTracker().getFramerateLimit(), (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) >> 20));
				if (round++ == TIMES) { if (unfocused(mc)) { start(); next(7); } else { log("DONE"); next(9); mc.stop(); } return; }
				TitleBar.show(6);
				next(5);
			} }
			case 5 -> { if (after(AWAY)) { log("away: really minimised " + TitleBar.minimised(false) + ", Minecraft says " + mc.getWindow().isIconified() + ", limit " + mc.getFramerateLimitTracker().getFramerateLimit()); TitleBar.show(9); next(6); } }
			case 6 -> { if (after(round == TIMES ? 12 : 3)) { mc.setScreen(null); start(); next(4); } }
			case 7 -> { if (after(5)) {
				double fps = frames / ((System.nanoTime() - frameStart) / 1e9);
				log(String.format(java.util.Locale.ROOT, "Minecraft wrongly thinks it is in the background: %.0f FPS, Minecraft's own reason %s, limit %d", fps, mc.getFramerateLimitTracker().getThrottleReason(), mc.getFramerateLimitTracker().getFramerateLimit()));
				log("DONE"); next(9); mc.stop();
			} }
			default -> {}
		}
	}

	/** 26.3 also slows down when it believes its fullscreen window is not in front; a missed message leaves it like that. */
	private static boolean unfocused(Minecraft mc) {
		try {
			var f = mc.getWindow().getClass().getDeclaredField("focused");
			f.setAccessible(true);
			f.setBoolean(mc.getWindow(), false);
			return true;
		} catch (ReflectiveOperationException | RuntimeException e) { return false; } // not on 1.21.11
	}

	private static void start() { frames = 0; frameStart = System.nanoTime(); }

	private static void world(Minecraft mc) {
		String name = "vanta-selftest-" + System.currentTimeMillis();
		var data = WorldDataConfiguration.DEFAULT;
		LevelSettings settings = new LevelSettings(name, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data); // one line: the 26.3 build rewrites it
		mc.createWorldOpenFlows().createFreshLevel(name, settings, new WorldOptions(12345L, true, false),
				WorldPresets::createNormalWorldDimensions, mc.screen);
	}
}
