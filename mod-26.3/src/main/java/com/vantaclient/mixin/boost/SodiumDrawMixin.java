package com.vantaclient.mixin.boost;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;

/** Nothing to do from Minecraft 26.2 on, see {@link com.vantaclient.perf.VulkanChoice}. */
@Pseudo
@Mixin(targets = "com.vantaclient.none.OnlyUpTo261", remap = false)
public abstract class SodiumDrawMixin {}
