package com.vantaclient.util;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.input.KeyEvent;

/**
 * Keys and mouse buttons as the numbers Vanta uses everywhere. Minecraft 26.x reads them from SDL,
 * which counts differently from GLFW (left click is 1 instead of 0, Right Shift 229 instead of 344),
 * so nothing outside this class may compare Minecraft's own numbers.
 */
public final class Keys {
	private Keys() {}

	public static final int ESCAPE = 256, ENTER = 257, BACKSPACE = 259, DELETE = 261, RIGHT = 262, LEFT = 263, DOWN = 264, UP = 265, HOME = 268, END = 269, RIGHT_SHIFT = 344;

	public static int of(KeyEvent e) {
		return switch (e.key()) {
			case InputConstants.KEY_ESCAPE -> ESCAPE;
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> ENTER;
			case InputConstants.KEY_BACKSPACE -> BACKSPACE;
			case InputConstants.KEY_DELETE -> DELETE;
			case InputConstants.KEY_RIGHT -> RIGHT;
			case InputConstants.KEY_LEFT -> LEFT;
			case InputConstants.KEY_DOWN -> DOWN;
			case InputConstants.KEY_UP -> UP;
			case InputConstants.KEY_HOME -> HOME;
			case InputConstants.KEY_END -> END;
			case InputConstants.KEY_RSHIFT -> RIGHT_SHIFT;
			default -> -1;
		};
	}

	/** 0 = left, 1 = right, 2 = middle, more = the side buttons. */
	public static int button(int minecrafts) {
		return switch (minecrafts) {
			case InputConstants.MOUSE_BUTTON_LEFT -> 0;
			case InputConstants.MOUSE_BUTTON_RIGHT -> 1;
			case InputConstants.MOUSE_BUTTON_MIDDLE -> 2;
			default -> minecrafts + 10;
		};
	}
}
