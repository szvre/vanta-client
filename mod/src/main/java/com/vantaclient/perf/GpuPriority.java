package com.vantaclient.perf;

import com.sun.jna.Function;
import com.sun.jna.Pointer;
import com.vantaclient.VantaClient;

/**
 * Lets Windows go first on the graphics card. Windows needs the card to put the finished picture on the screen.
 * A game that keeps it at 100 % draws hundreds of frames, but only 2 to 8 a second are shown (measured in
 * fullscreen at 240 Hz: standing still, in chat, in the inventory). With a lower priority for the game's own
 * process the pictures get through and the card still works at full load, so no waiting is needed.
 *
 * <p>This is part of Windows' own graphics scheduler (since Windows 8), not of one maker's driver. Lowering
 * the own priority needs no special rights, and it ends with the game.
 *
 * <p>The lowest class also lets every other program go first. Beside a game in the browser that used 90 % of the
 * card alone, Minecraft got 70 to 80 FPS with stalls of 0.2 s; one class higher the two share it (260 FPS, no
 * stalls). So while {@link GpuOthers} sees such a program, that class is used.
 */
final class GpuPriority {
	private GpuPriority() {}

	private static final int LOWEST = 0, SHARED = 1, NORMAL = 2;
	/** For the benchmark: always this class while "Smooth picture" is on. */
	private static int LOWER = Integer.getInteger("vanta.gpuPriority", -1);

	private static int now = NORMAL;
	private static boolean failed = !System.getProperty("os.name", "").startsWith("Windows");

	/** Before every frame; only a change does anything. Returns whether Windows goes first now. */
	static boolean lower(boolean on) {
		if (failed) return false;
		int wanted = !on ? NORMAL : LOWER >= 0 ? LOWER : GpuOthers.busy() ? SHARED : LOWEST;
		if (wanted == now) return on;
		try {
			Pointer self = Pointer.createConstant(-1L); // "this process"
			int result = Function.getFunction("gdi32", "D3DKMTSetProcessSchedulingPriorityClass").invokeInt(new Object[]{self, wanted});
			if (result != 0) throw new IllegalStateException("result 0x" + Integer.toHexString(result));
			now = wanted;
			VantaClient.LOG.info("Vanta: {}", !on ? "Windows no longer goes first on the graphics card" : wanted == LOWEST ? "Windows goes first on the graphics card" : "another program uses the graphics card (" + GpuOthers.seen() + "), the game shares it");
		} catch (RuntimeException | LinkageError e) {
			failed = true;
			VantaClient.LOG.info("Vanta: the graphics priority can't be changed ({}), short waits are used instead", e.toString());
		}
		return on && !failed;
	}
}
