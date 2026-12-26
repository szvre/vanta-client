package com.vantaclient.util;

import com.sun.jna.Function;
import com.sun.jna.Pointer;
import com.sun.jna.ptr.IntByReference;
import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;

/**
 * The colour of the Minecraft window's title bar (Windows 11; Windows 10 only knows light and dark).
 * Windows draws the bar, so this costs nothing while playing.
 */
public final class TitleBar {
	private TitleBar() {}

	public static final String[] NAMES = {"Black", "Dark grey", "White", "Accent colour", "Own colour", "Windows default"};
	private static final int DARK_MODE = 20, BORDER = 34, CAPTION = 35, TEXT = 36;
	private static final boolean WINDOWS = System.getProperty("os.name", "").startsWith("Windows");

	private static long hwnd;
	private static int applied = Integer.MIN_VALUE;
	private static int systemDark = -1;

	/** 0xRRGGBB, or -1 for Windows' own colour. */
	private static int wanted() {
		VantaConfig c = VantaConfig.get();
		return switch (c.titleBar) {
			case 1 -> 0x1C1C22;
			case 2 -> 0xFFFFFF;
			case 3 -> c.accent & 0xFFFFFF;
			case 4 -> c.titleBarColor & 0xFFFFFF;
			case 5 -> -1;
			default -> 0x000000;
		};
	}

	/** Called when the window is made. */
	public static void window(long handle) {
		if (!WINDOWS) return;
		hwnd = nativeHandle(handle);
		applied = Integer.MIN_VALUE;
		tick();
	}

	/** Every client tick: only does something when the setting has changed. */
	public static void tick() {
		if (hwnd == 0) return;
		int w = wanted();
		if (w == applied) return;
		try {
			if (systemDark < 0) {
				IntByReference v = new IntByReference();
				Function.getFunction("dwmapi", "DwmGetWindowAttribute").invokeInt(new Object[]{new Pointer(hwnd), DARK_MODE, v, 4});
				systemDark = v.getValue();
			}
			boolean dark = w >= 0 && luminance(w) < 0.55;
			set(DARK_MODE, w < 0 ? systemDark : dark ? 1 : 0);
			set(CAPTION, w < 0 ? -1 : bgr(w));
			set(BORDER, w < 0 ? -1 : bgr(w));
			set(TEXT, w < 0 ? -1 : dark ? 0xFFFFFF : 0x000000);
		} catch (RuntimeException | LinkageError e) {
			VantaClient.LOG.warn("Vanta: could not colour the title bar: {}", e.toString());
			hwnd = 0;
		}
		applied = w;
	}

	/** Is the window really minimised? Minecraft only remembers the last message about it, which can be wrong. */
	public static boolean minimised(boolean minecraftSays) {
		if (hwnd == 0) return minecraftSays;
		try {
			return Function.getFunction("user32", "IsIconic").invokeInt(new Object[]{new Pointer(hwnd)}) != 0;
		} catch (RuntimeException | LinkageError e) {
			return minecraftSays;
		}
	}

	private static void set(int attribute, int value) {
		Function.getFunction("dwmapi", "DwmSetWindowAttribute").invokeInt(new Object[]{new Pointer(hwnd), attribute, new IntByReference(value), 4});
	}

	private static int bgr(int rgb) { return (rgb & 0xFF) << 16 | (rgb & 0xFF00) | (rgb >> 16 & 0xFF); }

	private static double luminance(int rgb) {
		return (0.299 * (rgb >> 16 & 255) + 0.587 * (rgb >> 8 & 255) + 0.114 * (rgb & 255)) / 255;
	}

	/** The window's Windows handle, from GLFW (1.21.x) or SDL (26.x). */
	private static long nativeHandle(long handle) {
		try {
			return (long) Class.forName("org.lwjgl.glfw.GLFWNativeWin32").getMethod("glfwGetWin32Window", long.class).invoke(null, handle);
		} catch (ReflectiveOperationException | LinkageError ignored) {
			// not GLFW
		}
		try {
			int props = (int) Class.forName("org.lwjgl.sdl.SDLVideo").getMethod("SDL_GetWindowProperties", long.class).invoke(null, handle);
			return (long) Class.forName("org.lwjgl.sdl.SDLProperties").getMethod("SDL_GetPointerProperty", int.class, CharSequence.class, long.class)
					.invoke(null, props, "SDL.window.win32.hwnd", 0L);
		} catch (ReflectiveOperationException | LinkageError e) {
			VantaClient.LOG.warn("Vanta: no window handle for the title bar colour: {}", e.toString());
			return 0;
		}
	}
}
