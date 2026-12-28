package com.vantaclient.compat;

import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

/** 1.21.8 and older: text can't hold a picture, so the logo is a letter of its own font (assets/vanta/font/badge.json). */
public final class Logo {
	private Logo() {}

	private static final Style STYLE = Style.EMPTY.withFont(Identifier.fromNamespaceAndPath("vanta", "badge")).withColor(0xFFFFFF).withItalic(false).withoutShadow();

	public static Component text(boolean gold) {
		return Component.literal(gold ? "b" : "a").withStyle(STYLE);
	}
}
