package com.vantaclient.mixin;

import com.vantaclient.screen.MainMenu;
import com.vantaclient.util.Grey;
import net.minecraft.client.renderer.texture.CubemapTextureProvider;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** 26.4 version: the moving picture behind the main menu loses its colours with the Black and white design. */
@Mixin(CubemapTextureProvider.class)
public abstract class PanoramaMixin {
	@Inject(method = "prepareState(Lnet/minecraft/server/packs/resources/ResourceManager;Lnet/minecraft/resources/Identifier;)Lnet/minecraft/client/renderer/texture/TextureContents;", at = @At("RETURN"))
	private void vanta$grey(ResourceManager resources, Identifier id, CallbackInfoReturnable<TextureContents> cir) {
		if (MainMenu.PANORAMA.equals(id)) Grey.panorama(cir.getReturnValue().image());
	}
}
