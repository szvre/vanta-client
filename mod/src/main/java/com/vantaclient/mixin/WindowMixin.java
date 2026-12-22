package com.vantaclient.mixin;

import com.mojang.blaze3d.platform.Window;
import com.vantaclient.util.TitleBar;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Colours the title bar as soon as the game window exists. */
@Mixin(Window.class)
public abstract class WindowMixin {
	@Inject(method = "<init>", at = @At("TAIL"))
	private void vanta$titleBar(CallbackInfo ci) {
		TitleBar.window(((Window) (Object) this).handle());
	}
}
