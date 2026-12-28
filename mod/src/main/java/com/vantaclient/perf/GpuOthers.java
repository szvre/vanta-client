package com.vantaclient.perf;

import com.sun.jna.Memory;
import com.sun.jna.NativeLibrary;
import com.sun.jna.Pointer;
import com.sun.jna.WString;
import com.sun.jna.platform.win32.Kernel32;
import com.sun.jna.platform.win32.Tlhelp32;
import com.sun.jna.platform.win32.WinDef;
import com.sun.jna.platform.win32.WinNT;
import com.sun.jna.ptr.IntByReference;
import com.sun.jna.ptr.PointerByReference;
import com.vantaclient.VantaClient;

import java.util.HashMap;
import java.util.Map;

/**
 * Whether another program (a game in the browser, a render) uses much of the graphics card right now. From
 * Windows' own counters, the ones Task Manager shows, so it works with a card of any maker. Read in the
 * background about once a second; the game never waits for it.
 */
final class GpuOthers {
	private GpuOthers() {}

	/**
	 * Percent of the card. From MUCH on another program counts, until it stays below LITTLE for a while: once the
	 * game shares with it, it uses far less (measured: 65 % before, 7 to 12 % after), so LITTLE is close to nothing.
	 */
	private static final double MUCH = 25, LITTLE = 4;
	/** Readings. Every time it was wrong to go back, the wait doubles, so it can't flip to and fro. */
	private static final int CALM = 7, LONGEST = 56, SOON = 20;
	private static final long EVERY = 800;
	private static final int MORE_DATA = 0x800007D2, AS_DOUBLE = 0x200, ITEM = 24;

	private static volatile boolean busy;
	private static volatile long wanted;
	private static boolean started;
	private static int calm, needed = CALM, sinceBack = SOON;

	/** Watches only while this is asked for. */
	static boolean busy() {
		wanted = System.nanoTime();
		if (!started) {
			started = true;
			Thread t = new Thread(GpuOthers::watch, "Vanta other programs on the graphics card");
			t.setDaemon(true);
			t.setPriority(Thread.MIN_PRIORITY);
			t.start();
		}
		return busy;
	}

	/** One reading: at once when another program needs the card, back only after a calm while. */
	static boolean next(boolean busy, double most) {
		if (!busy) {
			if (sinceBack < SOON) sinceBack++;
			else needed = CALM;
			if (most < MUCH) return false;
			if (sinceBack < SOON) needed = Math.min(LONGEST, needed * 2);
			calm = 0;
			return true;
		}
		calm = most < LITTLE ? calm + 1 : 0;
		if (calm < needed) return true;
		sinceBack = 0;
		return false;
	}

	private static void watch() {
		try {
			NativeLibrary pdh = NativeLibrary.getInstance("pdh");
			PointerByReference query = new PointerByReference(), counter = new PointerByReference();
			check(pdh.getFunction("PdhOpenQueryW").invokeInt(new Object[]{null, null, query}));
			check(pdh.getFunction("PdhAddEnglishCounterW").invokeInt(new Object[]{query.getValue(), new WString("\\GPU Engine(*)\\Utilization Percentage"), null, counter}));
			var collect = pdh.getFunction("PdhCollectQueryData");
			var read = pdh.getFunction("PdhGetFormattedCounterArrayW");
			Memory buffer = new Memory(64 * 1024);
			long self = ProcessHandle.current().pid();
			while (true) {
				Thread.sleep(EVERY);
				if (System.nanoTime() - wanted > 3_000_000_000L) continue; // switched off
				if (collect.invokeInt(new Object[]{query.getValue()}) != 0) continue;
				IntByReference size = new IntByReference((int) buffer.size()), count = new IntByReference();
				int result = read.invokeInt(new Object[]{counter.getValue(), AS_DOUBLE, size, count, buffer});
				if (result == MORE_DATA) {
					buffer = new Memory(size.getValue() * 2L);
					continue;
				}
				if (result != 0) continue; // the first reading has nothing to compare with
				busy = next(busy, most(buffer, count.getValue(), self));
			}
		} catch (InterruptedException | RuntimeException | LinkageError e) {
			busy = false;
			VantaClient.LOG.info("Vanta: can't see what other programs use of the graphics card ({})", e.toString());
		}
	}

	private static double most(Memory items, int count, long self) {
		Map<Integer, Double> use = new HashMap<>();
		for (int i = 0; i < count; i++) {
			if (items.getInt(i * (long) ITEM + 8) > 1) continue; // no valid value
			double value = items.getDouble(i * (long) ITEM + 16);
			if (value < 0.5) continue;
			Pointer text = items.getPointer(i * (long) ITEM);
			String name = text.getWideString(0).toLowerCase(java.util.Locale.ROOT);
			int pid = pid(name);
			if (pid > 4 && pid != self && !name.contains("copy") && !name.contains("video")) use.merge(pid, value, Double::sum);
		}
		double most = 0;
		int who = 0;
		for (var e : use.entrySet()) if (e.getValue() > most && (e.getValue() < LITTLE || !isWindows(e.getKey()))) { most = e.getValue(); who = e.getKey(); }
		seen = most < LITTLE ? "nothing much" : (who == otherPid ? otherName : "a program") + " " + Math.round(most) + " %";
		return most;
	}

	private static volatile String seen = "not measured";
	private static String otherName = "a program";

	/** For the log: the program that uses the graphics card most, besides the game and Windows. */
	static String seen() { return seen; }

	/** From "pid_1234_luid_…_engtype_3d". */
	static int pid(String name) {
		int end = name.indexOf('_', 4);
		if (!name.startsWith("pid_") || end < 0) return 0;
		try {
			return Integer.parseInt(name.substring(4, end));
		} catch (NumberFormatException e) {
			return 0;
		}
	}

	private static int windowsPid, otherPid;

	/** Whether that is the part of Windows that puts the pictures on the screen: the game must stay behind it. */
	private static boolean isWindows(int pid) {
		if (pid == windowsPid) return true;
		if (pid == otherPid) return false;
		WinNT.HANDLE all = Kernel32.INSTANCE.CreateToolhelp32Snapshot(Tlhelp32.TH32CS_SNAPPROCESS, new WinDef.DWORD(0));
		try {
			var p = new Tlhelp32.PROCESSENTRY32.ByReference();
			for (boolean more = Kernel32.INSTANCE.Process32First(all, p); more; more = Kernel32.INSTANCE.Process32Next(all, p)) {
				if (p.th32ProcessID.intValue() != pid) continue;
				String exe = com.sun.jna.Native.toString(p.szExeFile);
				if (exe.equalsIgnoreCase("dwm.exe") || exe.equalsIgnoreCase("csrss.exe")) {
					windowsPid = pid;
					return true;
				}
				otherName = exe;
			}
		} finally {
			Kernel32.INSTANCE.CloseHandle(all);
		}
		otherPid = pid;
		return false;
	}

	private static void check(int result) {
		if (result != 0) throw new IllegalStateException("result 0x" + Integer.toHexString(result));
	}
}
