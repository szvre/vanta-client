package com.vantaclient.mixin;

import com.vantaclient.config.VantaConfig;
import com.vantaclient.screen.MainMenu;
import com.vantaclient.screen.Shortcuts;
import com.vantaclient.screen.TitleLayout;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.ArrayList;

/**
 * Puts the chosen Vanta main menu in place of Minecraft's buttons, or (Classic) adds Vanta's player
 * and side buttons to them. With the client hidden, nothing here changes.
 */
@Mixin(TitleScreen.class)
public abstract class TitleScreenMixin extends Screen {
	@Unique private MainMenu vanta$menu;

	protected TitleScreenMixin(Component title) {
		super(title);
	}

	@Shadow private Component getMultiplayerDisabledReason() { return null; }

	@Inject(method = "init", at = @At("HEAD"))
	private void vanta$before(CallbackInfo ci) {
		MainMenu.syncDesign();
		MainMenu.syncPanorama();
		MainMenu.syncModMenu();
	}

	@Inject(method = "init", at = @At("TAIL"))
	private void vanta$addSide(CallbackInfo ci) {
		vanta$menu = null;
		if (MainMenu.active()) {
			vanta$menu = new MainMenu(this, getMultiplayerDisabledReason(), this.width, this.height);
			this.clearWidgets();
			for (AbstractWidget w : vanta$menu.widgets()) this.addRenderableWidget(w);
			return;
		}
		if (MainMenu.original()) return;
		TitleLayout.addTitle(this, w -> this.addRenderableWidget(w), this.width, this.height);
		if (!TitleLayout.enabled()) return;
		AbstractWidget realms = null;
		for (var c : this.children()) {
			if (!(c instanceof AbstractWidget w) || w.getMessage() == null) continue;
			// Mojang's copyright line moves to the bottom-left (where the version text was), so the
			// Vanta logo can sit in the bottom-right corner like in the pause menu
			if (w.getMessage().getString().startsWith("Copyright Mojang")) w.setX(2);
			if (w.getMessage().getContents() instanceof TranslatableContents t && t.getKey().equals("menu.online")) realms = w;
		}
		// Realms lives in the Vanta menu; its place goes to the Mods button
		if (realms != null && !VantaConfig.get().realmsButton) {
			this.removeWidget(realms);
			this.addRenderableWidget(Button.builder(Component.translatableWithFallback("modmenu.title", "Mods"), b -> Shortcuts.openMods(this))
					.bounds(realms.getX(), realms.getY(), realms.getWidth(), realms.getHeight()).build());
		}
	}

	@Inject(method = "render", at = @At("HEAD"), cancellable = true)
	private void vanta$render(GuiGraphics g, int mx, int my, float delta, CallbackInfo ci) {
		MainMenu.watchDesign(this);
		if (vanta$menu == null) return;
		// buttons other mods add to Minecraft's own menu have no place in these designs (Classic keeps them)
		if (this.children().size() != vanta$menu.widgets().size())
			for (GuiEventListener c : new ArrayList<GuiEventListener>(this.children())) if (!vanta$menu.widgets().contains(c)) this.removeWidget(c);
		this.renderPanorama(g, delta);
		vanta$menu.draw(g, mx, my, delta);
		ci.cancel();
	}
}
