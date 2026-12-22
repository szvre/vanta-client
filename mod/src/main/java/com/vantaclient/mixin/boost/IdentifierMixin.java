package com.vantaclient.mixin.boost;

import com.vantaclient.perf.Boost;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Reuses names that were already checked (see {@link Boost}). */
@Mixin(Identifier.class)
public abstract class IdentifierMixin {
	@Inject(method = "fromNamespaceAndPath", at = @At("HEAD"), cancellable = true)
	private static void vanta$known(String namespace, String path, CallbackInfoReturnable<Identifier> cir) {
		Identifier id = Boost.known(namespace, path);
		if (id != null) cir.setReturnValue(id);
	}

	@Inject(method = "fromNamespaceAndPath", at = @At("RETURN"))
	private static void vanta$remember(String namespace, String path, CallbackInfoReturnable<Identifier> cir) {
		Boost.remember(cir.getReturnValue());
	}
}
