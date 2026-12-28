package com.vantaclient.mixin;

import net.minecraft.client.Options;
import net.minecraft.client.tutorial.TutorialSteps;
import net.minecraft.sounds.SoundSource;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.io.File;

/**
 * The very first start of an instance (no options.txt yet): sound at 60 %, music at 20 %, no
 * "Welcome to Minecraft" accessibility page before the main menu, no caution page before Multiplayer
 * and no tutorial pop-ups. Existing settings are never touched.
 */
@Mixin(Options.class)
public abstract class OptionsMixin {
	@Shadow @Final private File optionsFile;

	@Inject(method = "load", at = @At("HEAD"))
	private void vanta$firstStart(CallbackInfo ci) {
		if (optionsFile == null || optionsFile.exists()) return;
		Options o = (Options) (Object) this;
		o.onboardAccessibility = false;
		o.skipMultiplayerWarning = true;
		o.tutorialStep = TutorialSteps.NONE;
		o.getSoundSourceOptionInstance(SoundSource.MASTER).set(0.6);
		o.getSoundSourceOptionInstance(SoundSource.MUSIC).set(0.2);
	}
}
