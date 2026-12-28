package com.vantaclient.perf;

import com.sun.jna.Function;
import com.sun.jna.Memory;
import com.vantaclient.VantaClient;

import java.net.InetAddress;

/**
 * Says where a ping spike came from. While you play on a server it asks your router for an answer a few times a
 * second (the same as Windows' ping, a few bytes at home, nothing goes to the internet). When the server's answer
 * is late and the router's was late too, the delay is in the Wi-Fi or cable at home, not in the server or the game.
 */
public final class HomeLink {
	private HomeLink() {}

	private static final int EVERY = 300, KEPT = 64, GIVE_UP = 20;
	private static final long[] at = new long[KEPT];
	private static final int[] took = new int[KEPT];
	private static int n;
	private static volatile long wanted;
	private static volatile boolean started;
	private static volatile boolean known;

	/** Every now and then while on a server; it stops by itself 10 seconds later. */
	public static void watch() {
		wanted = System.currentTimeMillis();
		if (started) return;
		started = true;
		Thread t = new Thread(HomeLink::run, "Vanta router answers");
		t.setDaemon(true);
		t.start();
	}

	/** Writes the spike down a moment later, once the router's late answers are in as well. */
	public static void spike(int ms, long usual) {
		long now = System.currentTimeMillis();
		Thread t = new Thread(() -> {
			try { Thread.sleep(1200); } catch (InterruptedException e) { return; }
			VantaClient.LOG.info("Vanta ping spike: {} ms instead of about {}{}", ms, usual, cause(ms, usual, known ? worst(now - ms - 700, now + 1200) : -1));
		}, "Vanta ping spike");
		t.setDaemon(true);
		t.start();
	}

	public static String cause(int ms, long usual, int router) {
		if (router < 0) return "";
		return router >= (ms - usual) / 2 ? ". Your router was late too (" + router + " ms): it is the Wi-Fi or cable at home, not the server" : ". Your router answered in " + router + " ms: it is the internet or the server, not your Wi-Fi";
	}

	private static synchronized int worst(long from, long to) {
		int w = -1;
		for (int i = 0; i < Math.min(n, KEPT); i++) if (at[i] + took[i] >= from && at[i] <= to) w = Math.max(w, took[i]);
		return w;
	}

	private static synchronized void keep(long sent, int ms) {
		at[n % KEPT] = sent;
		took[n++ % KEPT] = ms;
	}

	private static void run() {
		InetAddress router = null;
		int silent = 0;
		try {
			while (true) {
				Thread.sleep(EVERY);
				if (System.currentTimeMillis() - wanted > 10_000) { router = null; silent = 0; continue; }
				if (silent >= GIVE_UP && !known) continue; // this router doesn't answer
				if (router == null && (router = router()) == null) { silent = GIVE_UP; known = false; continue; }
				long sent = System.currentTimeMillis(), t = System.nanoTime();
				boolean answered = router.isReachable(1500);
				if (answered) known = true;
				else silent++;
				if (known) keep(sent, (int) ((System.nanoTime() - t) / 1_000_000));
			}
		} catch (InterruptedException | java.io.IOException | RuntimeException | LinkageError e) {
			known = false;
			VantaClient.LOG.info("Vanta: can't ask the router for its ping ({})", e.toString());
		}
	}

	/** The next stop on the way to the internet, from Windows' routing table. */
	private static InetAddress router() throws java.io.IOException {
		if (!System.getProperty("os.name", "").startsWith("Windows")) return null;
		Memory row = new Memory(56);
		if (Function.getFunction("iphlpapi", "GetBestRoute").invokeInt(new Object[]{0x01010101, 0, row}) != 0) return null;
		byte[] hop = row.getByteArray(12, 4);
		InetAddress a = InetAddress.getByAddress(hop);
		return a.isSiteLocalAddress() ? a : null;
	}
}
