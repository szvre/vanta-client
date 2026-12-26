package com.vantabench;

import com.sun.jna.Function;
import com.sun.jna.platform.win32.Kernel32;
import com.sun.jna.platform.win32.WinNT;

import java.nio.file.Files;
import java.nio.file.Path;

/** Mood "p1s0": graphics priority class of the game (0 idle, 1 below normal, 2 normal) and of the test page (its pid is in -Dvantabench.otherPid=file). */
final class Share {
	private Share() {}

	static void set(String mood) {
		try {
			var f = Class.forName("com.vantaclient.perf.GpuPriority").getDeclaredField("LOWER");
			f.setAccessible(true);
			f.setInt(null, mood.charAt(1) == 'a' ? -1 : mood.charAt(1) - '0'); // "pa": Vanta decides
			int other = mood.length() > 3 && mood.charAt(2) == 's' ? mood.charAt(3) - '0' : 2;
			String file = System.getProperty("vantabench.otherPid");
			if (file == null) return;
			int pid = Integer.parseInt(Files.readString(Path.of(file)).trim());
			WinNT.HANDLE h = Kernel32.INSTANCE.OpenProcess(0x0200 | 0x1000, false, pid);
			if (h == null) { System.out.println("share: no handle for " + pid + ", error " + Kernel32.INSTANCE.GetLastError()); return; }
			int r = Function.getFunction("gdi32", "D3DKMTSetProcessSchedulingPriorityClass").invokeInt(new Object[]{h, other});
			Kernel32.INSTANCE.CloseHandle(h);
			System.out.println("share: " + mood + " other -> " + other + " result 0x" + Integer.toHexString(r));
		} catch (Exception | LinkageError e) {
			System.out.println("share: failed " + e);
		}
	}
}
