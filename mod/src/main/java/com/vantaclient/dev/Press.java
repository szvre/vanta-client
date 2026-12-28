package com.vantaclient.dev;

import net.minecraft.client.Minecraft;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonInfo;

/** Developer self-test: a press as Windows reports it, through Minecraft's own handlers. Older versions have their own copy. */
final class Press {
	private Press() {}

	static String key(Minecraft mc, int key, int action) {
		long w = mc.getWindow().handle();
		return call(mc.keyboardHandler, new Class<?>[]{long.class, int.class, KeyEvent.class}, w, action, new KeyEvent(key, 0, 0));
	}

	static String mouse(Minecraft mc, int button, int action) {
		long w = mc.getWindow().handle();
		return call(mc.mouseHandler, new Class<?>[]{long.class, MouseButtonInfo.class, int.class}, w, new MouseButtonInfo(button, 0), action);
	}

	/** The handler's method taking exactly these; its name differs between versions. */
	private static String call(Object handler, Class<?>[] takes, Object... args) {
		for (var m : handler.getClass().getDeclaredMethods()) {
			if (!java.util.Arrays.equals(m.getParameterTypes(), takes)) continue;
			m.setAccessible(true);
			try {
				m.invoke(handler, args);
				return null;
			} catch (ReflectiveOperationException e) { return "input: " + e.getCause(); }
		}
		return "no input method in " + handler.getClass();
	}
}
