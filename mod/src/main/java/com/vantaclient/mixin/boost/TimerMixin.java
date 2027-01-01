package com.vantaclient.mixin.boost;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.vantaclient.perf.SmoothTime;
import it.unimi.dsi.fastutil.floats.FloatUnaryOperator;
import org.objectweb.asm.Opcodes;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;

/** Movement between two game ticks in exact time instead of whole milliseconds, see {@link SmoothTime}. */
@Mixin(targets = "net.minecraft.client.DeltaTracker$Timer")
public abstract class TimerMixin {
	@Shadow @Final private float msPerTick;
	@Shadow @Final private FloatUnaryOperator targetMsptProvider;
	@Unique private final SmoothTime vanta$game = new SmoothTime(), vanta$real = new SmoothTime();

	@WrapOperation(method = "advanceGameTime", at = @At(value = "FIELD", target = "Lnet/minecraft/client/DeltaTracker$Timer;deltaTicks:F", opcode = Opcodes.PUTFIELD))
	private void vanta$game(@org.spongepowered.asm.mixin.injection.Coerce Object timer, float ticks, Operation<Void> set) {
		set.call(timer, vanta$game.exact(ticks, targetMsptProvider.apply(msPerTick)));
	}

	@WrapOperation(method = "advanceRealTime", at = @At(value = "FIELD", target = "Lnet/minecraft/client/DeltaTracker$Timer;realtimeDeltaTicks:F", opcode = Opcodes.PUTFIELD))
	private void vanta$real(@org.spongepowered.asm.mixin.injection.Coerce Object timer, float ticks, Operation<Void> set) {
		set.call(timer, vanta$real.exact(ticks, msPerTick));
	}
}
