package com.vantaclient.mixin.boost;

import com.mojang.blaze3d.buffers.GpuFence;
import com.mojang.blaze3d.systems.CommandEncoder;
import com.vantaclient.perf.Boost;
import com.vantaclient.perf.FrameFence;
import net.minecraft.client.renderer.MappableRingBuffer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** Minecraft's ring buffers share one GPU marker per frame (see {@link FrameFence}). */
@Mixin(MappableRingBuffer.class)
public abstract class RingBufferMixin {
	@Redirect(method = "rotate", at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/systems/CommandEncoder;createFence()Lcom/mojang/blaze3d/buffers/GpuFence;"), require = 0)
	private GpuFence vanta$shared(CommandEncoder encoder) {
		return Boost.fence ? FrameFence.now() : encoder.createFence();
	}
}
