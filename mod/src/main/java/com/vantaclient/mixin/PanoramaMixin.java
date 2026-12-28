package com.vantaclient.mixin;

import com.vantaclient.screen.MainMenu;
import com.vantaclient.util.Grey;
import net.minecraft.client.renderer.texture.CubeMapTexture;
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The moving picture behind the main menu loses its colours with the Black and white design. */
@Mixin(CubeMapTexture.class)
public abstract class PanoramaMixin extends ReloadableTexture {
	protected PanoramaMixin(Identifier id) {
		super(id);
	}

	@Inject(method = "loadContents", at = @At("RETURN"))
	private void vanta$grey(ResourceManager resources, CallbackInfoReturnable<TextureContents> cir) {
		if (!MainMenu.PANORAMA.equals(resourceId())) return;
		Grey.panorama(cir.getReturnValue().image());
	}
}
