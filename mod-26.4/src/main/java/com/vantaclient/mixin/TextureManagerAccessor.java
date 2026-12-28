package com.vantaclient.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.compat.Tex;
import net.minecraft.client.renderer.texture.SkinTextureDownloader;
import net.minecraft.core.ClientAsset;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.concurrent.CompletableFuture;

/** 26.4 version: the game no longer keeps the pixels of downloaded skins, so {@link Tex} takes a copy. */
@Mixin(SkinTextureDownloader.class)
public abstract class TextureManagerAccessor {
	@Inject(method = "registerTextureInManager", at = @At("HEAD"))
	private void vanta$keep(ClientAsset.Texture texture, NativeImage img, CallbackInfoReturnable<CompletableFuture<ClientAsset.Texture>> cir) {
		Tex.downloaded(texture.texturePath(), img);
	}
}
