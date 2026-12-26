package com.vantaclient.online;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.objects.AtlasSprite;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Knows which players in the tab list also play on Vanta Client, by asking the Vanta online
 * service (-Dvanta.service, set by the launcher). Only players who allow the badge are reported.
 * Requests run off the render thread, at most every 20 s, and only when the player list changed.
 */
public final class VantaOnline {
	private static final String SERVICE = Social.service();
	/** The logo as a GUI-atlas sprite (assets/vanta/textures/gui/sprites/badge.png), drawn inline as a text object. */
	private static final AtlasSprite BADGE = new AtlasSprite(Identifier.withDefaultNamespace("gui"), Identifier.fromNamespaceAndPath("vanta", "badge"));
	private static final AtlasSprite BADGE_GOLD = new AtlasSprite(Identifier.withDefaultNamespace("gui"), Identifier.fromNamespaceAndPath("vanta", "badge_gold"));
	/** Vanta's own accounts wear the golden logo. */
	private static final Set<UUID> GOLD = Set.of(UUID.fromString("0f1d65f8-d84d-4dbf-8cf8-b7371beabf66"), UUID.fromString("888dcb7d-8216-4013-a67c-875424d91a19"));
	private static final Set<UUID> vanta = ConcurrentHashMap.newKeySet();
	private static final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
	private static volatile boolean busy;
	private static long lastAsk;
	private static int lastHash;
	private static int tickCount;

	private VantaOnline() {
	}

	/** The name with the Vanta logo after it, for Vanta players (and yourself). */
	public static Component decorate(PlayerInfo info, Component name) {
		UUID id = info.getProfile().id();
		Minecraft mc = Minecraft.getInstance();
		boolean self = mc.player != null && mc.player.getUUID().equals(id);
		if (!self && !vanta.contains(id)) return name;
		MutableComponent out = name.copy();
		out.append(Component.object(GOLD.contains(id) ? BADGE_GOLD : BADGE).withStyle(Style.EMPTY.withoutShadow()));
		return out;
	}

	/** Called every client tick; refreshes in the background when needed. */
	public static void tick(Minecraft mc) {
		if (SERVICE.isEmpty() || busy || mc.getConnection() == null) return;
		// at most once a second: the player list is only looked at when a request may be due
		if (++tickCount % 20 != 0) return;
		Collection<PlayerInfo> players = mc.getConnection().getOnlinePlayers();
		Set<UUID> ids = new HashSet<>();
		for (PlayerInfo p : players) ids.add(p.getProfile().id());
		int hash = ids.hashCode();
		long now = System.currentTimeMillis();
		if (hash == lastHash && now - lastAsk < 180_000) return;
		if (now - lastAsk < 60_000) return; // the service counts requests per day
		lastAsk = now;
		lastHash = hash;
		if (ids.size() <= 1) return;
		JsonArray arr = new JsonArray();
		ids.stream().limit(500).forEach(u -> arr.add(u.toString()));
		JsonObject body = new JsonObject();
		body.add("uuids", arr);
		busy = true;
		HttpRequest req = HttpRequest.newBuilder(URI.create(SERVICE + "/v1/vanta-players"))
				.timeout(Duration.ofSeconds(8))
				.header("Content-Type", "application/json")
				.POST(HttpRequest.BodyPublishers.ofString(body.toString()))
				.build();
		http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
			try {
				if (err == null && res.statusCode() == 200) {
					JsonArray on = JsonParser.parseString(res.body()).getAsJsonObject().getAsJsonArray("vanta");
					Set<UUID> next = new HashSet<>();
					on.forEach(e -> {
						try {
							next.add(UUID.fromString(e.getAsString()));
						} catch (IllegalArgumentException ignored) {
						}
					});
					vanta.clear();
					vanta.addAll(next);
				}
			} catch (Exception ignored) {
			} finally {
				busy = false;
			}
		});
	}
}
