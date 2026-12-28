package com.vantaclient.compat;

/** A mouse button with the keys held with it. Minecraft has such a class since 1.21.9. */
public record MouseButtonInfo(int button, int modifiers) {
}
