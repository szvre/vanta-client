package com.vantaclient.compat;

import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.network.chat.contents.objects.AtlasSprite;
import net.minecraft.resources.Identifier;

/** The Vanta logo inside a line of text (tab list): a GUI-atlas sprite, assets/vanta/textures/gui/sprites/badge.png. Older versions have their own copy. */
public final class Logo {
	private Logo() {}

	private static final AtlasSprite WHITE = new AtlasSprite(Identifier.withDefaultNamespace("gui"), Identifier.fromNamespaceAndPath("vanta", "badge"));
	private static final AtlasSprite GOLD = new AtlasSprite(Identifier.withDefaultNamespace("gui"), Identifier.fromNamespaceAndPath("vanta", "badge_gold"));

	public static Component text(boolean gold) {
		return Component.object(gold ? GOLD : WHITE).withStyle(Style.EMPTY.withoutShadow());
	}
}
