package com.vantaclient.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/** Live numbers measured from real game events: server TPS, reach and combo. */
public final class Stats {
	private Stats() {}

	// ---------------- server TPS ----------------
	// The server sends its game time about once a second; game ticks passed / real seconds passed = TPS.
	private static long lastGameTime = -1, lastNanos;
	private static double tps = -1;

	public static void onServerTime(long gameTime) {
		long now = System.nanoTime();
		if (lastGameTime >= 0 && gameTime > lastGameTime) {
			double secs = (now - lastNanos) / 1e9;
			if (secs > 0.2 && secs < 30) {
				double t = Math.min(20.0, (gameTime - lastGameTime) / secs);
				tps = tps < 0 ? t : tps * 0.6 + t * 0.4;
			}
		}
		lastGameTime = gameTime;
		lastNanos = now;
	}

	/** -1 until the server has sent two time updates. Resets when you change world. */
	public static double tps() {
		if (tps >= 0 && (System.nanoTime() - lastNanos) / 1e9 > 5) return Math.min(tps, 20.0 / ((System.nanoTime() - lastNanos) / 1e9)); // the server has stalled
		return tps;
	}

	public static void resetWorld() {
		lastGameTime = -1;
		tps = -1;
		combo = 0;
		reach = -1;
	}

	// ---------------- reach and combo ----------------
	private static double reach = -1;
	private static long reachAt;
	private static int combo;
	private static long lastHit;
	private static int lastHurtTime;

	public static void onAttack(Player player, Entity target) {
		Vec3 eye = player.getEyePosition();
		AABB box = target.getBoundingBox();
		double cx = Math.max(box.minX, Math.min(eye.x, box.maxX));
		double cy = Math.max(box.minY, Math.min(eye.y, box.maxY));
		double cz = Math.max(box.minZ, Math.min(eye.z, box.maxZ));
		reach = eye.distanceTo(new Vec3(cx, cy, cz));
		reachAt = System.currentTimeMillis();
		long now = System.currentTimeMillis();
		combo = now - lastHit < 2500 ? combo + 1 : 1;
		lastHit = now;
	}

	// ---------------- live ping ----------------
	// Servers only refresh the player-list latency about every 30 s (and it starts at 0), so the
	// Ping module measures the round trip itself with Minecraft's own ping request (the packet
	// the F3 ping chart uses), once a second while the module is on.
	private static volatile long lastPongSent;
	private static volatile int livePing = -1;
	private static volatile long livePingAt;
	private static long lastPingRequest;
	private static final int[] recent = new int[3];
	private static int recentN, recentI;
	public static volatile boolean wantPing;
	/** The last two minutes of single measurements, newest last (-1 = no answer), for the ping graph. */
	private static final int[] history = new int[120];
	private static int historyN;
	public static int pingAgo(int back) {
		synchronized (recent) { return back >= Math.min(historyN, history.length) ? -1 : history[Math.floorMod(historyN - 1 - back, history.length)]; }
	}

	/** Called when a pong arrives (network thread, first pass only). */
	public static void onPong(long sentAt) {
		if (sentAt == lastPongSent) return; // the main-thread re-run of the same packet
		lastPongSent = sentAt;
		long rtt = net.minecraft.util.Util.getMillis() - sentAt;
		if (rtt < 0 || rtt > 60000) return;
		synchronized (recent) {
			recent[recentI] = (int) rtt;
			history[historyN++ % history.length] = (int) rtt;
			recentI = (recentI + 1) % recent.length;
			recentN = Math.min(recentN + 1, recent.length);
			int sum = 0;
			for (int i = 0; i < recentN; i++) sum += recent[i];
			livePing = Math.round(sum / (float) recentN);
		}
		livePingAt = System.currentTimeMillis();
	}

	/** The measured ping in ms, or -1 if there's no recent measurement. */
	public static int livePing() {
		return System.currentTimeMillis() - livePingAt < 5000 ? livePing : -1;
	}

	private static void pingTick(Minecraft mc) {
		var conn = mc.getConnection();
		boolean want = wantPing;
		wantPing = false; // the Ping module sets it again while it is shown
		if (!want || conn == null || mc.hasSingleplayerServer()) {
			if (conn == null) { livePing = -1; recentN = 0; historyN = 0; }
			return;
		}
		long now = net.minecraft.util.Util.getMillis();
		if (now - lastPingRequest < 1000) return;
		lastPingRequest = now;
		conn.send(new net.minecraft.network.protocol.ping.ServerboundPingRequestPacket(now));
	}

	/** Called every client tick: taking damage or 2.5 s without a hit ends a combo. */
	public static void tick() {
		Minecraft mc = Minecraft.getInstance();
		pingTick(mc);
		if (mc.player == null) return;
		int h = mc.player.hurtTime;
		if (h > lastHurtTime) combo = 0;
		lastHurtTime = h;
		if (System.currentTimeMillis() - lastHit > 2500) combo = 0;
	}

	public static double reach() { return reach; }
	public static long reachAge() { return System.currentTimeMillis() - reachAt; }
	public static int combo() { return combo; }
}
