package com.vantabench;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.InactivityFpsLimit;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.LevelSettings;
import net.minecraft.world.level.WorldDataConfiguration;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

/**
 * Developer frame-time benchmark, the same with or without Vanta installed. Only active with
 * -Dvantabench.out=<file>. Opens (or first creates) the world "vantabench" from a fixed seed,
 * turns the camera at a constant speed, warms up, then records every frame's duration and writes
 * average FPS, 1% / 0.1% lows, frame-time spread, GC pauses, heap and CPU use to the file.
 */
public final class Bench implements ClientModInitializer {
	// started by another launcher (no -D options possible): the same settings from a file in the temp folder
	static {
		Path p = Path.of(System.getProperty("java.io.tmpdir"), "vantabench.properties");
		if (System.getProperty("vantabench.out") == null && Files.exists(p)) {
			try (var in = Files.newInputStream(p)) {
				var props = new java.util.Properties();
				props.load(in);
				props.forEach((k, v) -> System.setProperty("vantabench." + k, String.valueOf(v)));
			} catch (java.io.IOException e) {
				// no benchmark then
			}
		}
	}
	public static final String OUT = System.getProperty("vantabench.out");
	public static final boolean ON = OUT != null;
	private static final Logger LOG = LoggerFactory.getLogger("VantaBench");
	private static final String WORLD = "vantabench";
	private static final double WARM_S = Double.parseDouble(System.getProperty("vantabench.warm", "35"));
	private static final double MEASURE_S = Double.parseDouble(System.getProperty("vantabench.seconds", "45"));
	private static final double TURN_DEG_PER_S = 18; // one full turn every 20 s

	private static int step, wait;
	private static long t0, measureStart, lastFrame;
	private static long[] frames = new long[200_000];
	private static int n;
	private static long gcCount0, gcTime0;
	private static JsonObject result;
	private static jdk.jfr.Recording recording;
	private static int phaseN;
	private static long phaseT;
	private static long unfocused;
	private static double cpuSum;
	private static int cpuN;
	private static long heapMax;
	private static long lastSample;

	@Override
	public void onInitializeClient() {
		if (ON) LOG.info("Vanta bench: armed, results go to {}", OUT);
	}

	// ---- A/B in one run: -Dvantabench.ab="none;indirect;threaded;indirect,threaded" switches Vanta Boost parts every 1.5 s
	private static final String[] AB = System.getProperty("vantabench.ab", "").isEmpty() ? new String[0] : System.getProperty("vantabench.ab").split(";");
	private static final String[] PARTS = System.getProperty("vantabench.parts", "indirect,threaded").split(",");
	private static final double SEG = 1.5;
	private static int seg = -1;
	private static long segStart;
	private static final double[] abTime = new double[AB.length];
	private static final long[] abFrames = new long[AB.length];
	private static final java.util.List<java.util.List<Double>> abMs = new java.util.ArrayList<>();
	static { for (int i = 0; i < AB.length; i++) abMs.add(new java.util.ArrayList<>()); }

	private static void ab(long now) {
		if (AB.length == 0 || measureStart == 0) return;
		int s = (int) ((now - measureStart) / 1e9 / SEG);
		int which = s % AB.length;
		if (s != seg) {
			seg = s;
			segStart = now;
			List<String> on = Arrays.asList(AB[which].split(","));
			try {
				var m = Class.forName("com.vantaclient.perf.Boost").getMethod("set", String.class, boolean.class);
				for (String p : PARTS) m.invoke(null, p, on.contains(p));
			} catch (Exception e) {
				LOG.error("Vanta bench: no Vanta Boost here: {}", e.toString());
			}
			return;
		}
		if (now - segStart < 300_000_000L) return; // let the switch settle
		double ms = (now - lastFrame) / 1e6;
		abTime[which] += ms;
		abFrames[which]++;
		abMs.get(which).add(ms);
	}

	// ---- slow frames: -Dvantabench.slow=<ms> writes what the render thread was doing in every frame longer than that
	private static final int SLOW = Integer.getInteger("vantabench.slow", 0);
	private static volatile long slowFrame;
	private static void slowWatch() {
		Thread game = Thread.currentThread();
		Thread t = new Thread(() -> {
			StringBuilder all = new StringBuilder();
			long id = 0;
			int k = 0;
			while (true) {
				java.util.concurrent.locks.LockSupport.parkNanos(500_000);
				long f = slowFrame;
				if (f == -1) { try { Files.writeString(Path.of(OUT + ".slow"), all.toString()); } catch (Exception e) { LOG.error("slow", e); } return; }
				if (f == 0) continue;
				if (f != id) { id = f; k = 0; }
				if (System.nanoTime() - f < (SLOW + 2L * k) * 1_000_000L) continue;
				k++;
				all.append(f).append('\t');
				for (StackTraceElement e : game.getStackTrace()) all.append(e.getClassName()).append('.').append(e.getMethodName()).append(';');
				all.append('\n');
			}
		}, "slow frames");
		t.setDaemon(true);
		t.setPriority(Thread.MAX_PRIORITY);
		t.start();
	}

	// ---- long session: -Dvantabench.soak=<seconds>: walks to new places, visits the Nether, rejoins, and writes a line every 10 s
	private static final int SOAK = Integer.getInteger("vantabench.soak", 0);
	private static long soakStart, soakLine, soakFrames, soakWorst, soakPrev, soakPing;
	private static int soakSec, soakPingMax, soakPingSum, soakPingN;
	private static boolean soakAway;
	/** Round trip of Minecraft's own ping packet, asked once a second (set by PongMixin). */
	public static void pong(long sentAt) {
		if (SOAK == 0 || sentAt == soakPing) return;
		soakPing = sentAt;
		int ms = (int) (net.minecraft.util.Util.getMillis() - sentAt);
		synchronized (Bench.class) { soakPingMax = Math.max(soakPingMax, ms); soakPingSum += ms; soakPingN++; }
	}

	private static void soakFrame(long now) {
		if (soakPrev != 0) { soakFrames++; soakWorst = Math.max(soakWorst, now - soakPrev); }
		soakPrev = now;
	}

	private static void soak(Minecraft mc) throws Exception {
		long now = System.nanoTime();
		if (soakStart == 0) {
			soakStart = soakLine = now;
			Files.writeString(Path.of(OUT + ".csv"), "sec,fps,worstMs,pingAvg,pingMax,tabPing,heapMb,heapAfterGcMb,threads,gcCount,gcMs,x,dim,focused\n");
		}
		int sec = (int) ((now - soakStart) / 1_000_000_000L);
		if (sec == soakSec) return;
		soakSec = sec;
		if (mc.player == null) { // left on purpose, or thrown out: go back in
			if (mc.getOverlay() == null && mc.screen != null && !(mc.screen instanceof net.minecraft.client.gui.screens.ConnectScreen) && sec % 5 == 0) {
				if (!soakAway) LOG.warn("Vanta soak: thrown out of the server: {}", mc.screen.getTitle().getString());
				soakAway = false;
				String server = System.getProperty("vantabench.server");
				net.minecraft.client.gui.screens.ConnectScreen.startConnecting(new TitleScreen(), mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(server),
						new net.minecraft.client.multiplayer.ServerData("Vanta bench", server, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false, null);
			}
			return;
		}
		mc.player.connection.send(new net.minecraft.network.protocol.ping.ServerboundPingRequestPacket(net.minecraft.util.Util.getMillis()));
		if (sec % 20 == 0) mc.player.connection.sendCommand(String.format(java.util.Locale.ROOT, "spreadplayers %d %d 0 8 false @s", (sec / 20 % 60) * 48, (sec / 1200) * 400));
		if (sec % 900 == 600) mc.player.connection.sendCommand("execute in minecraft:the_nether run tp @s 0 100 0");
		if (sec % 900 == 660) mc.player.connection.sendCommand("execute in minecraft:overworld run tp @s 0 120 0");
		if (sec % 1200 == 1100) { LOG.info("Vanta soak: leaving and rejoining"); soakAway = true; mc.disconnectFromWorld(net.minecraft.network.chat.Component.literal("soak")); return; }
		if (sec % 10 == 0) {
			double s = (now - soakLine) / 1e9;
			long[] gc = gc();
			long after = 0;
			for (var p : ManagementFactory.getMemoryPoolMXBeans()) if (p.getType() == java.lang.management.MemoryType.HEAP && p.getCollectionUsage() != null) after += p.getCollectionUsage().getUsed();
			var info = mc.player.connection.getPlayerInfo(mc.player.getUUID());
			String line;
			synchronized (Bench.class) {
				line = String.format(java.util.Locale.ROOT, "%d,%.0f,%.0f,%d,%d,%d,%d,%d,%d,%d,%d,%.0f,%s,%b%n", sec, soakFrames / s, soakWorst / 1e6, soakPingN == 0 ? -1 : soakPingSum / soakPingN, soakPingMax, info == null ? -1 : info.getLatency(),
						(Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) >> 20, after >> 20, Thread.activeCount(), gc[0], gc[1], mc.player.getX(), mc.level.dimension().identifier().getPath(), mc.isWindowActive());
				soakPingMax = soakPingSum = soakPingN = 0;
			}
			soakLine = now; soakFrames = 0; soakWorst = 0;
			Files.writeString(Path.of(OUT + ".csv"), line, java.nio.file.StandardOpenOption.APPEND);
		}
		if (sec >= SOAK) { Files.writeString(Path.of(OUT), "{\"soak\":" + sec + "}"); step = 5; }
	}

	// ---- what you do matters: -Dvantabench.moods="turn,still,chat,type,still,turn" measures each for a while, with what the render thread was busy with
	private static final String[] MOODS = System.getProperty("vantabench.moods", "").isEmpty() ? new String[0] : System.getProperty("vantabench.moods").split(",");
	private static final double MOOD_S = Double.parseDouble(System.getProperty("vantabench.moodSeconds", "12"));
	private static volatile int mood = -1;
	private static long moodStart, moodType;
	private static int openFrames, typed;
	private static final java.util.List<java.util.List<Double>> moodMs = new java.util.ArrayList<>();
	private static final java.util.List<java.util.Map<String, Integer>> moodBusy = new java.util.ArrayList<>();
	static { for (int i = 0; i < MOODS.length; i++) { moodMs.add(new java.util.ArrayList<>()); moodBusy.add(new java.util.concurrent.ConcurrentHashMap<>()); } }

	private static boolean turning() { return mood >= 0 && mood < MOODS.length && MOODS[mood].startsWith("w-") || mood < 0 || mood >= MOODS.length || MOODS[mood].startsWith("turn") || MOODS[mood].startsWith("walkturn"); }

	private static void moods(Minecraft mc, long now) {
		if (MOODS.length == 0 || measureStart == 0 || mood >= MOODS.length) return;
		if (mood < 0 || (now - moodStart) / 1e9 >= MOOD_S) {
			if (mood < 0) moodWatch(Thread.currentThread());
			mood++;
			moodStart = now;
			Feel.mood(mood > 0 ? MOODS[mood - 1] : null, mc, mood < MOODS.length ? MOODS[mood] : null);
			if (mood >= MOODS.length) { mc.setScreen(null); return; }
			String m = MOODS[mood];
			long h = mc.getWindow().handle();
			if (Boolean.getBoolean("vantabench.f3")) mc.debugEntries.setOverlayVisible(true);
			if (m.equals("min")) org.lwjgl.glfw.GLFW.glfwIconifyWindow(h);
			else if (org.lwjgl.glfw.GLFW.glfwGetWindowAttrib(h, org.lwjgl.glfw.GLFW.GLFW_ICONIFIED) != 0) org.lwjgl.glfw.GLFW.glfwRestoreWindow(h);
			if (m.matches("p[\\da].*")) Share.set(m);
			if (m.startsWith("w-")) System.setProperty("vanta.windowTest", m.substring(2));
			LOG.info("Vanta bench: mood {} at {}", m, System.currentTimeMillis());
			mc.options.framerateLimit().set(m.equals("cap") ? 30 : m.startsWith("cap") ? Integer.parseInt(m.substring(3)) : 260); // "cap": is a long slow stretch noticed?
			if (m.startsWith("chat") || m.startsWith("type")) mc.setScreen(new net.minecraft.client.gui.screens.ChatScreen("", false));
			else if (m.startsWith("cmd")) { typed = 1; mc.setScreen(new net.minecraft.client.gui.screens.ChatScreen("/", false)); }
			else if (m.equals("mods") || m.equals("wardrobe")) {
				try {
					long a = System.nanoTime();
					if (m.equals("mods")) Class.forName("com.vantaclient.screen.Shortcuts").getMethod("openMods", net.minecraft.client.gui.screens.Screen.class).invoke(null, (Object) null);
					else mc.setScreen((net.minecraft.client.gui.screens.Screen) Class.forName("com.vantaclient.screen.WardrobeScreen").getConstructor(net.minecraft.client.gui.screens.Screen.class).newInstance((Object) null));
					LOG.info("Vanta bench: opening {} took {} ms", m, (System.nanoTime() - a) / 1_000_000);
					openFrames = 6;
				} catch (Exception e) { LOG.error("Vanta bench: could not open {}", m, e); }
			}
			else mc.setScreen(null);
			return;
		}
		if (openFrames > 0) { openFrames--; LOG.info("Vanta bench:   frame after opening: {} ms", (now - lastFrame) / 1_000_000); }
		if (MOODS[mood].startsWith("fresh") && now - moodType > 100_000_000L && mc.player != null) { // flies over land nobody has seen yet: the server has to make it
			moodType = now;
			mc.player.connection.sendCommand("tp @s ~2.5 110 ~2.5");
		}
		if (MOODS[mood].startsWith("swim") && mc.player != null) swim(mc, now);
		boolean walk = MOODS[mood].startsWith("walk");
		if (walk != mc.options.keyUp.isDown()) mc.options.keyUp.setDown(walk);
		if (walk && mc.player != null) { mc.player.getAbilities().flying = false; mc.options.keyJump.setDown(mc.player.horizontalCollision); }
		if (mc.player != null) { // how evenly things move: the time the picture shows against the clock
			double shows = (mc.player.tickCount + (double) mc.getDeltaTracker().getGameTimeDeltaPartialTick(false)) * 50, clock = now / 1e6;
			if (lastShows != 0) steps.get(mood).add(Math.abs((shows - lastShows) - (clock - lastClock)));
			lastShows = shows; lastClock = clock;
		}
		if (MOODS[mood].startsWith("type") && now - moodType > 120_000_000L && mc.screen != null) {
			moodType = now;
			mc.screen.charTyped(new net.minecraft.client.input.CharacterEvent('a' + (int) (now / 1000 % 26), 0));
		}
		if (MOODS[mood].startsWith("cmd") && now - moodType > 150_000_000L && mc.screen != null) {
			moodType = now;
			String text = "/gamemode creative @s ";
			if (typed >= text.length()) { typed = 1; mc.setScreen(new net.minecraft.client.gui.screens.ChatScreen("/", false)); }
			else mc.screen.charTyped(new net.minecraft.client.input.CharacterEvent(text.charAt(typed++), 0));
		}
		if (MOODS[mood].startsWith("tab") != mc.options.keyPlayerList.isDown()) mc.options.keyPlayerList.setDown(MOODS[mood].startsWith("tab"));
		if ((now - moodStart) / 1e9 > 1.5 && mc.isWindowActive() && org.lwjgl.glfw.GLFW.glfwGetWindowAttrib(mc.getWindow().handle(), org.lwjgl.glfw.GLFW.GLFW_ICONIFIED) == 0) moodMs.get(mood).add((now - lastFrame) / 1e6);
	}

	private static double[] pool;
	private static long swimAt;
	private static boolean under;

	/** A tower of water: swims up, comes out at the top, stops for a moment, down again. */
	private static void swim(Minecraft mc, long now) {
		var c = mc.player.connection;
		if (pool == null) {
			pool = new double[]{Math.floor(mc.player.getX()) + 0.5, 90, Math.floor(mc.player.getZ()) + 0.5};
			int x = (int) Math.floor(pool[0]), z = (int) Math.floor(pool[2]);
			c.sendCommand("gamemode creative @s");
			c.sendCommand("fill " + (x - 2) + " 97 " + (z - 2) + " " + (x + 2) + " 104 " + (z + 2) + " glass");
			c.sendCommand("fill " + (x - 1) + " 98 " + (z - 1) + " " + (x + 1) + " 104 " + (z + 1) + " water");
			swimAt = now + 800_000_000L;
		}
		if (now < swimAt) return;
		mc.player.getAbilities().flying = false;
		if (!under) {
			under = true;
			swimAt = now + 2_000_000_000L;
			c.sendCommand("tp @s " + pool[0] + " 98 " + pool[2]);
			return;
		}
		LOG.info("Vanta bench: out of the water, was under: {}", mc.player.isUnderWater());
		c.sendCommand("tp @s " + pool[0] + " 106 " + pool[2]);
		under = false;
		swimAt = now + 1_500_000_000L;
	}

	private static double lastShows, lastClock;
	private static final java.util.List<java.util.List<Double>> steps = new java.util.ArrayList<>();
	static { for (int i = 0; i < MOODS.length; i++) steps.add(new java.util.ArrayList<>()); }
	private static void moodWatch(Thread game) {
		Thread t = new Thread(() -> {
			while (mood < MOODS.length) {
				java.util.concurrent.locks.LockSupport.parkNanos(4_000_000);
				int m = mood;
				if (m < 0 || m >= MOODS.length) continue;
				StackTraceElement[] st = game.getStackTrace();
				if (st.length == 0) continue;
				StringBuilder b = new StringBuilder(st[0].getClassName() + "." + st[0].getMethodName());
				int k = 0;
				for (StackTraceElement e : st) {
					String c = e.getClassName();
					if (c.startsWith("org.lwjgl") || c.startsWith("java.") || c.startsWith("jdk.") || c.contains("blaze3d")) continue;
					b.append(" < ").append(c.substring(c.lastIndexOf('.') + 1)).append('.').append(e.getMethodName());
					if (++k == 3) break;
				}
				moodBusy.get(m).merge(b.toString(), 1, Integer::sum);
			}
		}, "moods");
		t.setDaemon(true);
		t.start();
	}

	private static JsonArray moodResult() {
		JsonArray all = new JsonArray();
		for (int i = 0; i < MOODS.length; i++) {
			double[] a = moodMs.get(i).stream().mapToDouble(d -> d).sorted().toArray();
			if (a.length == 0) continue;
			JsonObject r = new JsonObject();
			r.addProperty("mood", MOODS[i]);
			r.addProperty("fps", Math.round(1000.0 * a.length / Arrays.stream(a).sum()));
			r.addProperty("low1", Math.round(1000.0 / tailMean(a, 0.01)));
			r.addProperty("frames", a.length);
			r.addProperty("median", Math.round(a[a.length / 2] * 1000) / 1000.0);
			r.addProperty("p999", Math.round(a[(int) (a.length * 0.999)] * 100) / 100.0);
			r.addProperty("over8ms", Arrays.stream(a).filter(v -> v > 8.4).count());
			r.addProperty("worstMs", Math.round(a[a.length - 1] * 10) / 10.0);
			double[] st = steps.get(i).stream().mapToDouble(d -> d).sorted().toArray();
			if (st.length > 100) r.addProperty("uneven", Math.round(st[st.length / 2] * 1000) / 1000.0 + "/" + Math.round(st[(int) (st.length * 0.95)] * 1000) / 1000.0);
			JsonArray busy = new JsonArray();
			int total = moodBusy.get(i).values().stream().mapToInt(x -> x).sum();
			moodBusy.get(i).entrySet().stream().sorted((x, y) -> y.getValue() - x.getValue()).limit(12).forEach(e -> busy.add(100 * e.getValue() / Math.max(1, total) + "% " + e.getKey()));
			r.add("busy", busy);
			all.add(r);
		}
		return all;
	}

	/** Every frame (start of Minecraft.runTick). */
	public static void frame(Minecraft mc) {
		Feel.frame(mc);
		long now = System.nanoTime();
		soakFrame(now);
		Passes.frame(measureStart != 0 && step == 4);
		if (t0 == 0 || mc.player == null) { lastFrame = now; return; }
		Joined.frame(now);
		double s = (now - t0) / 1e9;
		moods(mc, now);
		float yaw = turning() ? (float) ((s * TURN_DEG_PER_S) % 360.0) : 90f;
		if (mood < 0 || mood >= MOODS.length || !MOODS[mood].startsWith("mouse")) { // there the fake mouse turns the view
			mc.player.setYRot(yaw);
			mc.player.yRotO = yaw;
			mc.player.setYHeadRot(yaw);
			mc.player.setXRot(5f);
			mc.player.xRotO = 5f;
		}
		ab(now);
		if (measureStart != 0 && n < frames.length) {
			frames[n++] = now - lastFrame;
			if (!mc.isWindowActive()) unfocused++;
		}
		lastFrame = now;
		if (SLOW > 0 && measureStart != 0) { if (slowFrame == 0) slowWatch(); slowFrame = now; }
		if (measureStart != 0 && now - lastSample > 1_000_000_000L) {
			lastSample = now;
			// off the render thread: Windows needs up to 15 ms for this, which used to count as a slow frame every second
			java.util.concurrent.CompletableFuture.runAsync(() -> {
				if (!(ManagementFactory.getOperatingSystemMXBean() instanceof com.sun.management.OperatingSystemMXBean sun)) return;
				double l = sun.getProcessCpuLoad();
				synchronized (Bench.class) { if (l >= 0) { cpuSum += l; cpuN++; } }
			});
			heapMax = Math.max(heapMax, Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory());
		}
	}

	/** Every client tick: drives the run. */
	public static void tick(Minecraft mc) {
		if (wait > 0) { wait--; return; }
		try {
			switch (step) {
				case 0 -> {
					// (other clients have their own title screen)
					if (mc.screen != null && mc.level == null && mc.getOverlay() == null) { step = 1; wait = 100; }
				}
				case 1 -> {
					String server = System.getProperty("vantabench.server");
					if (server != null) {
						LOG.info("Vanta bench: joining server {}", server);
						net.minecraft.client.gui.screens.ConnectScreen.startConnecting(mc.screen, mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(server),
								new net.minecraft.client.multiplayer.ServerData("Vanta bench", server, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false, null);
					} else if (mc.getLevelSource().levelExists(WORLD)) {
						LOG.info("Vanta bench: opening the saved world");
						mc.createWorldOpenFlows().openWorld(WORLD, () -> {});
					} else {
						LOG.info("Vanta bench: creating the world (fixed seed)");
						var data = WorldDataConfiguration.DEFAULT;
						LevelSettings settings = new LevelSettings(WORLD, GameType.CREATIVE, false, Difficulty.PEACEFUL, true, new GameRules(data.enabledFeatures()), data);
						mc.createWorldOpenFlows().createFreshLevel(WORLD, settings, new WorldOptions(8675309L, false, false), WorldPresets::createNormalWorldDimensions, mc.screen);
					}
					step = 2;
				}
				case 2 -> {
					if (mc.player != null && mc.level != null && mc.screen == null) {
						mc.options.enableVsync().set(false);
						int rd = Integer.getInteger("vantabench.rd", 0);
						if (rd > 0) mc.options.renderDistance().set(rd);
						mc.options.framerateLimit().set(260); // "Unlimited"
						mc.options.inactivityFpsLimit().set(InactivityFpsLimit.MINIMIZED);
						mc.options.pauseOnLostFocus = false;
						mc.options.hideGui = false;
						if (Boolean.getBoolean("vantabench.samegfx")) {
							// the same picture in every client: Minecraft's own Fancy settings
							mc.options.entityShadows().set(true);
							mc.options.particles().set(net.minecraft.server.level.ParticleStatus.ALL);
							mc.options.cloudStatus().set(net.minecraft.client.CloudStatus.FANCY);
							mc.options.ambientOcclusion().set(true);
							mc.options.cutoutLeaves().set(true);
							mc.options.biomeBlendRadius().set(2);
							mc.options.mipmapLevels().set(4);
							mc.options.entityDistanceScaling().set(1.0);
							mc.options.simulationDistance().set(12);
							mc.options.improvedTransparency().set(false);
							mc.options.guiScale().set(2);
							mc.options.bobView().set(true);
							mc.options.vignette().set(true);
							mc.options.weatherRadius().set(10);
							mc.options.fov().set(70);
							mc.options.gamma().set(0.5);
						}
						mc.options.broadcastOptions(); // the server sends chunks for the distance it was told
						if (Boolean.getBoolean("vantabench.max")) org.lwjgl.glfw.GLFW.glfwSetWindowPos(mc.getWindow().handle(), 200, 200);
						if (Boolean.getBoolean("vantabench.max")) org.lwjgl.glfw.GLFW.glfwMaximizeWindow(mc.getWindow().handle());
						if (Boolean.getBoolean("vantabench.window")) org.lwjgl.glfw.GLFW.glfwSetWindowSize(mc.getWindow().handle(), Integer.getInteger("vantabench.w", 1280), Integer.getInteger("vantabench.h", 720));
						mc.player.connection.sendCommand("time set 6000");
						mc.player.connection.sendCommand("weather clear 100000");
						mc.player.connection.sendCommand("tp @s 0 ~ 0");
						int crowd = Integer.getInteger("vantabench.entities", 0);
						if (crowd > 0) {
							// the same crowd every run: old ones removed, then animals that walk around and villagers that stand still
							mc.player.connection.sendCommand("kill @e[type=!player]");
							mc.player.connection.sendCommand("kill @e[type=item]"); // what they dropped
							mc.player.connection.sendCommand("kill @e[type=experience_orb]");
							for (int i = 0; i < crowd; i++) {
								double a = i * 2.399963, d = 4 + (i % 12) * 1.5; // golden-angle spiral around you
								String type = i % 3 == 0 ? "villager" : i % 3 == 1 ? "cow" : "sheep";
								String nbt = type.equals("villager") ? " {NoAI:1b,PersistenceRequired:1b}" : " {PersistenceRequired:1b}";
								mc.player.connection.sendCommand(String.format(java.util.Locale.ROOT, "execute at @s run summon minecraft:%s ~%.1f ~2 ~%.1f%s", type, Math.cos(a) * d, Math.sin(a) * d, nbt));
							}
							LOG.info("Vanta bench: spawned {} entities", crowd);
						}
						setHud(System.getProperty("vantabench.hud"));
						t0 = System.nanoTime();
						LOG.info("Vanta bench: in the world, warming up {} s", WARM_S);
						step = 3;
					}
				}
				case 3 -> {
					if (SOAK > 0) { step = 20; return; }
					if ((System.nanoTime() - t0) / 1e9 >= WARM_S) {
						mc.player.connection.sendCommand("time set 6000");
						long[] gc = gc();
						gcCount0 = gc[0];
						gcTime0 = gc[1];
						measureStart = System.nanoTime();
						lastSample = 0;
						// a covered or hidden game is slowed down: bring it to the front, and count frames without focus
						if (!Boolean.getBoolean("vantabench.max")) org.lwjgl.glfw.GLFW.glfwRestoreWindow(mc.getWindow().handle());
						org.lwjgl.glfw.GLFW.glfwFocusWindow(mc.getWindow().handle());
						LOG.info("Vanta bench: measuring {} s", MEASURE_S);
						step = 4;
					}
				}
				case 4 -> {
					if ((System.nanoTime() - measureStart) / 1e9 >= MEASURE_S) {
						write(mc);
						step = Boolean.getBoolean("vantabench.phases") ? 10 : 5;
						wait = 20;
					}
				}
				case 20 -> soak(mc);
				case 5 -> {
					slowFrame = -1;
					Thread.sleep(200);
					LOG.info("Vanta bench: DONE");
					mc.stop();
					step = 6;
				}
				// more phases in the same run: a normal Java profile with the mobs, then a measurement without them
				case 10 -> {
					String jfr = System.getProperty("vantabench.jfr");
					if (jfr != null) {
						recording = new jdk.jfr.Recording(); // some of Mojang's Java copies have no ready-made profiles
						recording.enable("jdk.ExecutionSample").withPeriod(java.time.Duration.ofMillis(10));
						recording.enable("jdk.NativeMethodSample").withPeriod(java.time.Duration.ofMillis(10));
						recording.start();
						wait = 400;
					}
					step = 11;
				}
				case 11 -> {
					if (recording != null) {
						recording.dump(Path.of(System.getProperty("vantabench.jfr")));
						recording.close();
					}
					mc.player.connection.sendCommand("kill @e[type=!player]");
					mc.player.connection.sendCommand("kill @e[type=item]");
					mc.player.connection.sendCommand("kill @e[type=experience_orb]");
					step = 12;
					wait = 80;
				}
				case 12 -> {
					phaseN = n;
					phaseT = System.nanoTime();
					step = 13;
					wait = 300;
				}
				case 13 -> {
					double sec = (System.nanoTime() - phaseT) / 1e9;
					result.addProperty("noMobsFps", (n - phaseN) / sec);
					Files.writeString(Path.of(OUT), new GsonBuilder().setPrettyPrinting().create().toJson(result));
					LOG.info("Vanta bench: without mobs avg {} fps", Math.round((n - phaseN) / sec));
					step = 5;
				}
				default -> {}
			}
		} catch (Exception e) {
			LOG.error("Vanta bench: failed", e);
			step = 5;
		}
	}

	private static long[] gc() {
		long c = 0, t = 0;
		for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) {
			// ZGC reports its concurrent cycles as a separate bean: only count the stop-the-world pauses
			if (b.getName().contains("Cycles")) continue;
			c += Math.max(0, b.getCollectionCount());
			t += Math.max(0, b.getCollectionTime());
		}
		return new long[]{c, t};
	}

	/** "none" turns every Vanta HUD module off, a comma list turns exactly those on (Vanta only). */
	private static void setHud(String spec) {
		if (spec == null) return;
		try {
			Class<?> hud = Class.forName("com.vantaclient.hud.Hud");
			List<?> mods = (List<?>) hud.getField("MODULES").get(null);
			List<String> want = spec.equals("none") ? List.of() : Arrays.asList(spec.split(","));
			for (Object m : mods) {
				String id = (String) m.getClass().getField("id").get(m);
				m.getClass().getField("enabled").setBoolean(m, want.contains(id));
			}
			LOG.info("Vanta bench: Vanta HUD modules on: {}", want);
		} catch (ClassNotFoundException e) {
			LOG.info("Vanta bench: Vanta is not installed");
		} catch (Exception e) {
			LOG.warn("Vanta bench: could not set the HUD: {}", e.toString());
		}
	}

	private static void write(Minecraft mc) throws Exception {
		long elapsed = System.nanoTime() - measureStart;
		long[] ft = Arrays.copyOf(frames, n);
		double[] ms = new double[n];
		double sum = 0;
		for (int i = 0; i < n; i++) { ms[i] = ft[i] / 1e6; sum += ms[i]; }
		double mean = sum / n;
		double var = 0;
		for (double v : ms) var += (v - mean) * (v - mean);
		double[] sorted = ms.clone();
		Arrays.sort(sorted);
		long[] gc = gc();
		JsonObject o = new JsonObject();
		o.addProperty("label", System.getProperty("vantabench.label", ""));
		o.addProperty("frames", n);
		if (AB.length > 0) {
			JsonObject r = new JsonObject();
			for (int i = 0; i < AB.length; i++) {
				double[] a = abMs.get(i).stream().mapToDouble(d -> d).sorted().toArray();
				if (a.length > 0) r.addProperty(AB[i], String.format(java.util.Locale.ROOT, "avg %.0f fps, median %.3f ms, 1%% low %.0f", 1000.0 * abFrames[i] / abTime[i], a[a.length / 2], 1000.0 / tailMean(a, 0.01)));
			}
			o.add("ab", r);
		}
		if (MOODS.length > 0) o.add("moods", moodResult());
		if (Passes.ON) o.add("gpu", Passes.result());
		o.addProperty("seconds", elapsed / 1e9);
		o.addProperty("avgFps", n / (elapsed / 1e9));
		o.addProperty("low1Fps", 1000.0 / tailMean(sorted, 0.01));
		o.addProperty("low01Fps", 1000.0 / tailMean(sorted, 0.001));
		o.addProperty("frameMsAvg", mean);
		o.addProperty("frameMsStdev", Math.sqrt(var / n));
		o.addProperty("frameMsP99", sorted[(int) Math.min(n - 1, Math.floor(n * 0.99))]);
		o.addProperty("frameMsMax", sorted[n - 1]);
		o.addProperty("spikesOver33ms", Arrays.stream(ms).filter(v -> v > 33.3).count());
		o.addProperty("gcPauses", gc[0] - gcCount0);
		o.addProperty("gcPauseMs", gc[1] - gcTime0);
		o.addProperty("heapMaxMb", heapMax / 1048576);
		o.addProperty("processCpuPct", cpuN == 0 ? -1 : 100 * cpuSum / cpuN);
		o.addProperty("renderDistance", mc.options.renderDistance().get());
		o.addProperty("window", mc.getWindow().getWidth() + "x" + mc.getWindow().getHeight());
		o.addProperty("unfocusedFrames", unfocused);
		o.addProperty("sections", mc.levelRenderer.getSectionStatistics());
		o.addProperty("entities", mc.levelRenderer.getEntityStatistics());
		mc.options.save();
		try {
			o.addProperty("options", Files.readString(mc.gameDirectory.toPath().resolve("options.txt")));
		} catch (java.io.IOException e) {
			// kept elsewhere by this client
		}
		net.minecraft.client.Screenshot.takeScreenshot(mc.getMainRenderTarget(), img -> {
			try (img) {
				img.writeToFile(Path.of(OUT.replace(".json", ".png")));
			} catch (java.io.IOException e) {
				LOG.warn("Vanta bench: no picture: {}", e.toString());
			}
		});
		o.addProperty("java", System.getProperty("java.version"));
		JsonArray gcs = new JsonArray();
		ManagementFactory.getGarbageCollectorMXBeans().forEach(b -> gcs.add(b.getName()));
		o.add("gcNames", gcs);
		JsonArray jvm = new JsonArray();
		ManagementFactory.getRuntimeMXBean().getInputArguments().stream().filter(a -> a.startsWith("-XX") || a.startsWith("-Xm")).forEach(jvm::add);
		o.add("jvmArgs", jvm);
		o.addProperty("mods", FabricLoader.getInstance().getAllMods().size());
		o.addProperty("vanta", FabricLoader.getInstance().isModLoaded("vanta"));
		result = o;
		if (!Boolean.getBoolean("vantabench.phases")) Files.writeString(Path.of(OUT), new GsonBuilder().setPrettyPrinting().create().toJson(o));
		LOG.info("Vanta bench: {} frames, avg {} fps, 1% low {} fps", n, Math.round(n / (elapsed / 1e9)), Math.round(1000.0 / tailMean(sorted, 0.01)));
	}

	/** Mean of the slowest fraction of frames, in ms. */
	private static double tailMean(double[] sortedAsc, double frac) {
		int k = Math.max(1, (int) Math.round(sortedAsc.length * frac));
		double s = 0;
		for (int i = sortedAsc.length - k; i < sortedAsc.length; i++) s += sortedAsc[i];
		return s / k;
	}
}
