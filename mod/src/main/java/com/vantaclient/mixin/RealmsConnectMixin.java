package com.vantaclient.mixin;

import com.vantaclient.util.Reconnect;
import net.minecraft.realms.RealmsConnect;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A Realm is joined another way: no Reconnect button that would lead to the server before it. */
@Mixin(RealmsConnect.class)
public abstract class RealmsConnectMixin {
	@Inject(method = "connect", at = @At("HEAD"))
	private void vanta$realm(CallbackInfo ci) { Reconnect.trying(null); }
}
