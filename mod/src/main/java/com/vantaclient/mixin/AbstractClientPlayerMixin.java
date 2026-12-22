package com.vantaclient.mixin;

import com.vantaclient.VantaClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Local-only cape: your own player (on your screen only) wears the cape image chosen in the
 * Vanta launcher. Nothing is sent to the server; other players see your real skin and capes.
 */
@Mixin(AbstractClientPlayer.class)
public abstract class AbstractClientPlayerMixin {
	@Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
	private void vanta$localCape(CallbackInfoReturnable<PlayerSkin> cir) {
		if ((Object) this != Minecraft.getInstance().player) return;
		PlayerSkin s = cir.getReturnValue();
		// a skin just applied in the Wardrobe shows right away (Mojang's copy loads next start)
		PlayerSkin own = com.vantaclient.skin.SkinStore.ownOverride();
		if (own != null) s = new PlayerSkin(own.body(), s.cape(), s.elytra(), own.model(), s.secure());
		if (com.vantaclient.skin.Capes.officialChanged()) s = new PlayerSkin(s.body(), com.vantaclient.skin.Capes.officialNow(), s.elytra(), s.model(), s.secure());
		ClientAsset.Texture cape = VantaClient.localCape();
		if (cape != null) s = new PlayerSkin(s.body(), cape, s.elytra(), s.model(), s.secure());
		cir.setReturnValue(s);
	}
}
