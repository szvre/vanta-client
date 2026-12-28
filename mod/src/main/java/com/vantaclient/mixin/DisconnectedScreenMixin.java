package com.vantaclient.mixin;

import com.vantaclient.util.Reconnect;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.layouts.LinearLayout;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * A Reconnect button under "Back to Server List". It is one of Minecraft's own buttons in the screen's own
 * layout, so its size, spacing, GUI scale and the font and look of your resource packs are the same.
 */
@Mixin(DisconnectedScreen.class)
public abstract class DisconnectedScreenMixin {
	@Shadow @Final private LinearLayout layout;
	@Shadow @Final private Screen parent;

	@Inject(method = "init", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/layouts/LinearLayout;arrangeElements()V"))
	private void vanta$reconnect(CallbackInfo ci) {
		if (Reconnect.possible()) this.layout.addChild(Button.builder(Component.literal("Reconnect"), b -> Reconnect.now(this.parent)).width(200).build());
	}
}
