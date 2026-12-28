package com.vantaclient.compat;

/** Windows' own handle of the game window, or 0. Minecraft 26.3 makes its window with SDL and has its own version of this file. */
public final class NativeWindow {
	private NativeWindow() {}

	public static long of(long handle) {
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
			com.vantaclient.VantaClient.LOG.warn("Vanta: no window handle for the title bar colour: {}", e.toString());
			return 0;
		}
	}
}
