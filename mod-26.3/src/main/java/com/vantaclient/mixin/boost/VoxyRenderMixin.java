package com.vantaclient.mixin.boost;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;

/** Only needed together with NVIDIA's second core, which Vanta uses on Minecraft 1.21.x. */
@Pseudo
@Mixin(targets = "me.cortex.voxy.client.core.VoxyRenderSystem", remap = false)
public abstract class VoxyRenderMixin {}
