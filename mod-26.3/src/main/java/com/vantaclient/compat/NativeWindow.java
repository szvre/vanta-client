package com.vantaclient.compat;

import org.lwjgl.sdl.SDLProperties;
import org.lwjgl.sdl.SDLVideo;

/** Windows' own handle of the game window, or 0. */
public final class NativeWindow {
	private NativeWindow() {}

	public static long of(long handle) {
		return SDLProperties.SDL_GetPointerProperty(SDLVideo.SDL_GetWindowProperties(handle), SDLVideo.SDL_PROP_WINDOW_WIN32_HWND_POINTER, 0L);
	}
}
