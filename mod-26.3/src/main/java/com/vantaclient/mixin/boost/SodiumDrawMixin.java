package com.vantaclient.mixin.boost;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;

/** 26.3 version: Sodium 0.9 draws its terrain through a new renderer, so there is nothing to change here. */
@Pseudo
@Mixin(targets = "com.vantaclient.none.NotOn263", remap = false)
public abstract class SodiumDrawMixin {
}
