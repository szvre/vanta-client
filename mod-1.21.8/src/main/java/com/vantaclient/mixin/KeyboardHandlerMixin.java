package com.vantaclient.mixin;

import com.vantaclient.screen.VantaMenuScreen;
import com.vantaclient.util.Keys;
import net.minecraft.client.KeyboardHandler;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.input.KeyEvent;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Right Shift opens the Vanta menu: while playing, on the main menu and on the game menu. */
@Mixin(KeyboardHandler.class)
public abstract class KeyboardHandlerMixin {
	@Shadow @Final private Minecraft minecraft;

	private static final int RELEASE = 0, PRESS = 1; // anything else is Windows repeating a held key

	/**
	 * The key ends here: passed on, the same press (or a held key repeating) would reach the menu that
	 * just opened, which closes on Right Shift.
	 */
	@Inject(method = "keyPress", at = @At("HEAD"), cancellable = true)
	private void vanta$openMenu(long window, int key, int scancode, int action, int modifiers, CallbackInfo ci) {
		if (action == RELEASE || Keys.of(new KeyEvent(key, scancode, modifiers)) != Keys.RIGHT_SHIFT || window != 0 && window != minecraft.getWindow().handle()) return;
		if (action != PRESS) {
			if (minecraft.screen != null) ci.cancel();
			return;
		}
		if (minecraft.getOverlay() != null) return;
		var from = minecraft.screen;
		if (from == null ? minecraft.player == null : !(from instanceof TitleScreen || from instanceof PauseScreen)) return;
		ci.cancel();
		minecraft.setScreen(new VantaMenuScreen(from));
	}
}
