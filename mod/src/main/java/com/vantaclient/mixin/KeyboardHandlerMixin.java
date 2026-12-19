package com.vantaclient.mixin;

import com.vantaclient.screen.VantaMenuScreen;
import net.minecraft.client.KeyboardHandler;
import net.minecraft.client.Minecraft;
import net.minecraft.client.input.KeyEvent;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Right Shift in game (no screen open) opens the Vanta menu. */
@Mixin(KeyboardHandler.class)
public abstract class KeyboardHandlerMixin {
	@Shadow @Final private Minecraft minecraft;

	private static final int GLFW_KEY_RIGHT_SHIFT = 344;
	private static final int GLFW_PRESS = 1;

	@Inject(method = "keyPress", at = @At("HEAD"))
	private void vanta$openMenu(long window, int action, KeyEvent event, CallbackInfo ci) {
		if (action == GLFW_PRESS && event.key() == GLFW_KEY_RIGHT_SHIFT && window == minecraft.getWindow().handle()
				&& minecraft.screen == null && minecraft.player != null) {
			minecraft.execute(() -> minecraft.setScreen(new VantaMenuScreen()));
		}
	}
}
