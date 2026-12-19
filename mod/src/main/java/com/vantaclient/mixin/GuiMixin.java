package com.vantaclient.mixin;

import com.vantaclient.hud.Hud;
import com.vantaclient.hud.VanillaElement;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Draws the Vanta HUD after the vanilla HUD, and wraps each movable vanilla HUD part in the
 * transform the user set in the HUD editor (or skips it when hidden).
 */
@Mixin(Gui.class)
public abstract class GuiMixin {
	@Inject(method = "render", at = @At("TAIL"))
	private void vanta$renderHud(GuiGraphics g, DeltaTracker d, CallbackInfo ci) {
		Hud.render(g);
	}

	@Inject(method = "renderHotbarAndDecorations", at = @At("HEAD"), cancellable = true)
	private void vanta$hotbarStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.HOTBAR.begin(g)) ci.cancel(); }
	@Inject(method = "renderHotbarAndDecorations", at = @At("RETURN"))
	private void vanta$hotbarEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.HOTBAR.end(g); }

	@Inject(method = "renderBossOverlay", at = @At("HEAD"), cancellable = true)
	private void vanta$bossStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.BOSSBAR.begin(g)) ci.cancel(); }
	@Inject(method = "renderBossOverlay", at = @At("RETURN"))
	private void vanta$bossEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.BOSSBAR.end(g); }

	@Inject(method = "renderScoreboardSidebar", at = @At("HEAD"), cancellable = true)
	private void vanta$scoreStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.SCOREBOARD.begin(g)) ci.cancel(); }
	@Inject(method = "renderScoreboardSidebar", at = @At("RETURN"))
	private void vanta$scoreEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.SCOREBOARD.end(g); }

	@Inject(method = "renderOverlayMessage", at = @At("HEAD"), cancellable = true)
	private void vanta$actionStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.ACTIONBAR.begin(g)) ci.cancel(); }
	@Inject(method = "renderOverlayMessage", at = @At("RETURN"))
	private void vanta$actionEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.ACTIONBAR.end(g); }

	@Inject(method = "renderTitle", at = @At("HEAD"), cancellable = true)
	private void vanta$titleStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.TITLE.begin(g)) ci.cancel(); }
	@Inject(method = "renderTitle", at = @At("RETURN"))
	private void vanta$titleEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.TITLE.end(g); }

	@Inject(method = "renderEffects", at = @At("HEAD"), cancellable = true)
	private void vanta$effectsStart(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.EFFECTS.begin(g)) ci.cancel(); }
	@Inject(method = "renderEffects", at = @At("RETURN"))
	private void vanta$effectsEnd(GuiGraphics g, DeltaTracker d, CallbackInfo ci) { VanillaElement.EFFECTS.end(g); }
}
