package com.vantaclient.mixin;

import com.vantaclient.screen.TitleLayout;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Adds Vanta's player avatar and side buttons to the vanilla title screen. */
@Mixin(TitleScreen.class)
public abstract class TitleScreenMixin extends Screen {
	protected TitleScreenMixin(Component title) {
		super(title);
	}

	@Inject(method = "init", at = @At("TAIL"))
	private void vanta$addSide(CallbackInfo ci) {
		TitleLayout.addTitle(this, w -> this.addRenderableWidget(w), this.width, this.height);
		// Mojang's copyright line moves to the bottom-left (where the version text was), so the
		// Vanta logo can sit in the bottom-right corner like in the pause menu
		if (TitleLayout.enabled()) {
			for (var c : this.children()) {
				if (c instanceof net.minecraft.client.gui.components.AbstractWidget w && w.getMessage() != null
						&& w.getMessage().getString().startsWith("Copyright Mojang")) {
					w.setX(2);
				}
			}
		}
	}
}
