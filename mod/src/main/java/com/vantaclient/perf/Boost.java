package com.vantaclient.perf;

import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;

import org.lwjgl.system.MemoryStack;

import java.util.Arrays;

/**
 * Vanta Boost: takes away work the game and common mods repeat every frame although the answer
 * hasn't changed. Nothing looks different. Each part was measured by switching it on and off
 * within one run on a server with 80 mobs around (22 December 2026).
 */
public final class Boost {
	private Boost() {}

	private static final boolean OFF = Boolean.getBoolean("vanta.boost.off");
	/** VulkanMod draws without OpenGL: a plain OpenGL call would end the game there. */
	public static final boolean OPENGL = !net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("vulkanmod");
	public static boolean fence = !OFF && OPENGL;
	private static boolean stack = !OFF;
	private static boolean names = !OFF, looks = !OFF, maps = !OFF, writer = !OFF, sprites = !OFF;

	/** Switches one part on or off (for the developer benchmark). */
	public static void set(String part, boolean on) {
		switch (part) {
			case "names" -> names = on;
			case "looks" -> looks = on;
			case "maps" -> maps = on;
			case "writer" -> writer = on;
			case "sprites" -> sprites = on;
			case "indirect" -> IndirectDraws.enabled = on && IndirectDraws.ready();
			case "fence" -> fence = on && OPENGL;
			case "stack" -> stack = on;
			default -> { }
		}
	}

	// ---------------- the render thread's scratch memory ----------------
	private static Thread owner;
	private static MemoryStack scratch;

	public static MemoryStack pushStack() {
		if (stack && Thread.currentThread() == owner) return scratch.push();
		return MemoryStack.stackPush();
	}

	/** Once, on the render thread. */
	static void renderThread() {
		scratch = MemoryStack.stackGet();
		owner = Thread.currentThread();
	}

	// ---------------- texture names ----------------
	// Mods often build the same name ("minecraft", "textures/...") again for every heart, icon or
	// line of every frame, and Minecraft then checks it letter by letter. Names never change, so
	// the last ones are kept. Several threads may use this at once: at worst one checks a name again.
	private static final int SIZE = 1024;
	private static final Identifier[] NAMES = new Identifier[SIZE];

	private static int slot(String namespace, String path) {
		int h = namespace.hashCode() * 31 + path.hashCode();
		return (h ^ h >>> 15) & (SIZE - 1);
	}

	public static Identifier known(String namespace, String path) {
		if (!names || namespace == null || path == null) return null;
		Identifier id = NAMES[slot(namespace, path)];
		return id != null && id.getPath().equals(path) && id.getNamespace().equals(namespace) ? id : null;
	}

	public static void remember(Identifier id) {
		if (names && id != null) NAMES[slot(id.getNamespace(), id.getPath())] = id;
	}

	// ---------------- Health Indicators: "am I looking at this mob?" ----------------
	// It searches the world along your view again for every mob in every frame. Now once per mob and
	// game tick (20 times a second), which is as often as mobs move.
	private static final int[] LOOK_ID = new int[256];
	private static final boolean[] LOOK = new boolean[256];
	private static long lookTick = Long.MIN_VALUE;

	/** 1 = yes, 0 = no, -1 = not known this tick. */
	public static int lookedAt(Entity e) {
		Minecraft mc = Minecraft.getInstance();
		if (!looks || mc.level == null) return -1;
		long tick = mc.level.getGameTime();
		if (tick != lookTick) {
			lookTick = tick;
			Arrays.fill(LOOK_ID, Integer.MIN_VALUE);
			return -1;
		}
		int i = e.getId() & 255;
		return LOOK_ID[i] == e.getId() ? LOOK[i] ? 1 : 0 : -1;
	}

	public static void rememberLook(Entity e, boolean yes) {
		int i = e.getId() & 255;
		LOOK_ID[i] = e.getId();
		LOOK[i] = yes;
	}

	// ---------------- work that needs doing often, but not in every frame ----------------
	private static final long GAP = 10_000_000L; // 10 ms: at most 100 times a second
	private static long lastMapWork, lastWriting, lastSprites;

	/** The map itself is open: only then it needs every frame (chat, inventory and menus don't). */
	private static boolean mapOpen() {
		Minecraft mc = Minecraft.getInstance();
		return mc.screen != null && mc.screen.getClass().getName().startsWith("xaero.");
	}

	/** True when the map did its background work less than 10 ms ago and the map is not open. */
	public static boolean skipMapWork() {
		if (!maps || mapOpen()) return false;
		long now = System.nanoTime();
		if (now - lastMapWork < GAP) return true;
		lastMapWork = now;
		return false;
	}

	public static boolean skipMapWriting() {
		if (!writer || mapOpen()) return false;
		long now = System.nanoTime();
		if (now - lastWriting < GAP) return true;
		lastWriting = now;
		return false;
	}

	public static boolean skipSprites() {
		if (!sprites) return false;
		long now = System.nanoTime();
		if (now - lastSprites < GAP) return true;
		lastSprites = now;
		return false;
	}
}
