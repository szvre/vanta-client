package com.vantaclient.dev;

import net.minecraft.client.Minecraft;

/** 1.21.8 version. */
final class Press {
	private Press() {}

	static String key(Minecraft mc, int key, int action) {
		mc.keyboardHandler.keyPress(mc.getWindow().getWindow(), key, 0, action, 0);
		return null;
	}

	static String mouse(Minecraft mc, int button, int action) {
		for (var m : mc.mouseHandler.getClass().getDeclaredMethods()) {
			if (!java.util.Arrays.equals(m.getParameterTypes(), new Class<?>[]{long.class, int.class, int.class, int.class})) continue;
			m.setAccessible(true);
			try {
				m.invoke(mc.mouseHandler, mc.getWindow().getWindow(), button, action, 0);
				return null;
			} catch (ReflectiveOperationException e) { return "input: " + e.getCause(); }
		}
		return "no mouse button method";
	}
}
