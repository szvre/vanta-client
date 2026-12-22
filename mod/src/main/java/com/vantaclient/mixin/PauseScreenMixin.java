package com.vantaclient.mixin;

import com.vantaclient.screen.TitleLayout;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The Vanta buttons (right) and logo (bottom-right) on the Game Menu. */
@Mixin(PauseScreen.class)
public abstract class PauseScreenMixin extends Screen {
	protected PauseScreenMixin(Component title) {
		super(title);
	}

	@Inject(method = "init", at = @At("HEAD"))
	private void vanta$before(CallbackInfo ci) {
		com.vantaclient.screen.MainMenu.syncModMenu();
	}

	@Inject(method = "init", at = @At("TAIL"))
	private void vanta$badge(CallbackInfo ci) {
		TitleLayout.addPause(this, w -> this.addRenderableWidget(w), this.width, this.height);
	}
}
