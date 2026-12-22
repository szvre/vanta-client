package com.vantaclient.mixin.boost;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;

/** 26.3 version: 26.x has its own way of waiting for the GPU (and can run on Vulkan), so there is nothing to change here. */
@Pseudo
@Mixin(targets = "com.vantaclient.none.NotOn263", remap = false)
public abstract class RingBufferMixin {
}
