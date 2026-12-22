package com.vantaclient.perf;

/**
 * The memory of {@link DriverBoost}: one line of text that says how the last game with it ended.
 * No game classes in here, so it can be tested by itself.
 *
 * <ul>
 * <li>{@code running <time> <strikes>}: a game with it is running, or stopped without saying goodbye
 * <li>{@code pause <time> 0}: that happened twice in a row, so one game ran without it
 * <li>{@code ended}: the last game closed normally
 * <li>{@code off - <why>}: the graphics driver crashed; never again in this instance, until the file is deleted
 * </ul>
 */
public final class CrashGuard {
	private CrashGuard() {}

	/** {@code line} goes into the file; {@code use}: this game may run with it. */
	public record Next(boolean use, String line) {}

	/** When the game before this one started, in ms; a crash report newer than this belongs to it. */
	public static long since(String line) {
		String[] p = parts(line);
		try {
			return Long.parseLong(p[0].matches("\\d+") ? p[0] : p[1]); // only a number: written by Vanta 0.2 to 0.4
		} catch (RuntimeException e) {
			return Long.MAX_VALUE;
		}
	}

	/** @param driverCrash a crash report from after {@link #since} names the graphics driver */
	public static Next next(String line, boolean driverCrash, long now) {
		String[] p = parts(line);
		if (p[0].equals("off")) return new Next(false, line.trim());
		if (driverCrash) return new Next(false, "off - the graphics driver crashed. Delete this file to try again.");
		int strikes = 0;
		if (p.length > 2 && p[2].matches("\\d{1,3}")) strikes = Integer.parseInt(p[2]);
		if (p[0].equals("running")) {
			// once is usually somebody ending the game by force; twice in a row, one game runs without it
			if (++strikes >= 2) return new Next(false, "pause " + now + " 0");
		}
		return new Next(true, "running " + now + " " + strikes);
	}

	private static String[] parts(String line) { return (line == null ? "" : line.trim()).split("\\s+"); }
}
