package com.vantaclient.mixin;

import com.vantaclient.hud.VanillaElement;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * 26.3 version: the vanilla HUD moved from Gui to the new Hud class (render* became extract*).
 * Draws the Vanta HUD after the vanilla HUD and wraps each movable vanilla HUD part in the
 * transform set in the HUD editor (or skips it when hidden).
 */
@Mixin(Hud.class)
public abstract class GuiMixin {
	@Inject(method = "extractRenderState", at = @At("TAIL"))
	private void vanta$renderHud(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) {
		com.vantaclient.hud.Hud.render(g);
	}

	@Inject(method = "extractHotbarAndDecorations", at = @At("HEAD"), cancellable = true)
	private void vanta$hotbarStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.HOTBAR.begin(g)) ci.cancel(); }
	@Inject(method = "extractHotbarAndDecorations", at = @At("RETURN"))
	private void vanta$hotbarEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.HOTBAR.end(g); }

	@Inject(method = "extractBossOverlay", at = @At("HEAD"), cancellable = true)
	private void vanta$bossStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.BOSSBAR.begin(g)) ci.cancel(); }
	@Inject(method = "extractBossOverlay", at = @At("RETURN"))
	private void vanta$bossEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.BOSSBAR.end(g); }

	@Inject(method = "extractScoreboardSidebar", at = @At("HEAD"), cancellable = true)
	private void vanta$scoreStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.SCOREBOARD.begin(g)) ci.cancel(); }
	@Inject(method = "extractScoreboardSidebar", at = @At("RETURN"))
	private void vanta$scoreEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.SCOREBOARD.end(g); }

	@Inject(method = "extractOverlayMessage", at = @At("HEAD"), cancellable = true)
	private void vanta$actionStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.ACTIONBAR.begin(g)) ci.cancel(); }
	@Inject(method = "extractOverlayMessage", at = @At("RETURN"))
	private void vanta$actionEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.ACTIONBAR.end(g); }

	@Inject(method = "extractTitle", at = @At("HEAD"), cancellable = true)
	private void vanta$titleStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.TITLE.begin(g)) ci.cancel(); }
	@Inject(method = "extractTitle", at = @At("RETURN"))
	private void vanta$titleEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.TITLE.end(g); }

	@Inject(method = "extractEffects", at = @At("HEAD"), cancellable = true)
	private void vanta$effectsStart(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { if (!VanillaElement.EFFECTS.begin(g)) ci.cancel(); }
	@Inject(method = "extractEffects", at = @At("RETURN"))
	private void vanta$effectsEnd(GuiGraphicsExtractor g, DeltaTracker d, CallbackInfo ci) { VanillaElement.EFFECTS.end(g); }
}
