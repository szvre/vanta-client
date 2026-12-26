package com.vantabench;

import com.sun.jna.platform.win32.BaseTSD;
import com.sun.jna.platform.win32.User32;
import com.sun.jna.platform.win32.WinDef;
import com.sun.jna.platform.win32.WinUser;
import net.minecraft.client.Minecraft;
import org.lwjgl.opengl.GL32C;

import java.util.Arrays;

/**
 * What a player feels and FPS don't show (-Dvantabench.feel=true): the time from the start of a frame until the
 * graphics card has finished it, and whether the view turns evenly while a mouse moves at an even 1000 steps/s.
 */
public final class Feel {
	private Feel() {}
	static final boolean ON = Boolean.getBoolean("vantabench.feel");
	private static final int KEEP = 64;
	private static final long[] sync = new long[KEEP], begun = new long[KEEP];
	private static long made, done, start, last;
	private static float yaw;
	private static float[] lag = new float[200_000], turn = new float[200_000], took = new float[200_000];
	private static int lags, turns, queue, queued;
	private static volatile boolean mouse;

	/** Start of a frame. */
	static void frame(Minecraft mc) {
		if (!ON || mc.player == null) return;
		long now = System.nanoTime();
		check(now);
		if (mouse && last != 0 && turns < turn.length) {
			took[turns] = (now - last) / 1e6f;
			turn[turns++] = Math.abs(mc.player.getYRot() - yaw);
		}
		yaw = mc.player.getYRot();
		start = last = now;
	}

	private static void check(long now) {
		while (done < made) {
			int i = (int) (done % KEEP);
			if (made - done < KEEP - 1 && GL32C.glClientWaitSync(sync[i], 0, 0) == GL32C.GL_TIMEOUT_EXPIRED) break;
			GL32C.glDeleteSync(sync[i]);
			if (lags < lag.length) lag[lags++] = (now - begun[i]) / 1e6f;
			done++;
		}
		queue += (int) (made - done);
		queued++;
	}

	/** The frame was handed over. */
	public static void flipped() {
		if (!ON || start == 0) return;
		int i = (int) (made % KEEP);
		sync[i] = GL32C.glFenceSync(GL32C.GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
		begun[i] = start;
		made++;
	}

	static void mood(String before, Minecraft mc, String next) {
		if (!ON) return;
		if (before != null && lags > 100) {
			float[] a = Arrays.copyOf(lag, lags);
			Arrays.sort(a);
			StringBuilder s = new StringBuilder(String.format("feel %-6s delay ms: middle %.1f, 1 in 100 %.1f, worst %.1f | frames waiting %.1f", before, a[lags / 2], a[lags * 99 / 100], a[lags - 1], queue / (double) queued));
			if (turns > 100) { // compare how far the view turned with how long the frame took, in steps of 1/240 s
				double sumT = 0, sumY = 0, step = 0, stepT = 0, sq = 0; int n = 0, none = 0;
				for (int i = 0; i < turns; i++) { sumT += took[i]; sumY += turn[i]; if (turn[i] == 0) none++; }
				double speed = sumY / sumT;
				for (int i = 0; i < turns; i++) {
					step += turn[i]; stepT += took[i];
					if (stepT >= 1000 / 240.0) { double e = step / (stepT * speed) - 1; sq += e * e; n++; step = stepT = 0; }
				}
				s.append(String.format(" | turning: uneven by %.0f%%, frames without any turn %.0f%%, %.0f deg/s", 100 * Math.sqrt(sq / n), 100.0 * none / turns, speed * 1000));
			}
			System.out.println(s);
		}
		lags = turns = queue = queued = 0;
		last = 0;
		boolean on = next != null && next.startsWith("mouse");
		if (on && !mouse) {
			mouse = true;
			Thread t = new Thread(() -> move(mc), "bench mouse");
			t.setDaemon(true);
			t.setPriority(Thread.MAX_PRIORITY);
			t.start();
		} else mouse = on;
	}

	private static void move(Minecraft mc) {
		WinUser.INPUT in = new WinUser.INPUT();
		in.type = new WinDef.DWORD(WinUser.INPUT.INPUT_MOUSE);
		in.input.setType("mi");
		in.input.mi.dwFlags = new WinDef.DWORD(1); // relative movement
		in.input.mi.dwExtraInfo = new BaseTSD.ULONG_PTR(0);
		in.input.mi.dx = new WinDef.LONG(2);
		WinUser.INPUT[] one = (WinUser.INPUT[]) in.toArray(1);
		long next = System.nanoTime();
		while (mouse) {
			while (System.nanoTime() < next) Thread.onSpinWait();
			next = Math.max(next + 1_000_000, System.nanoTime() - 5_000_000);
			if (mc.isWindowActive() && mc.screen == null) User32.INSTANCE.SendInput(new WinDef.DWORD(1), one, in.size());
		}
	}
}
