package com.vantaclient.online;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

/**
 * Friends, chat and online status. Started from the Vanta launcher, the launcher does the work
 * (through {@link Bridge}). Started from anywhere else (Modrinth, the official launcher), the game
 * talks to the Vanta online service itself and signs in with the certificate Mojang gives every player for
 * signed chat. The game's session token is never sent to the service.
 * Nothing is stored on disk; the sign-in lasts until the game closes.
 */
public final class Social {
	/** The public Vanta online service; -Dvanta.service (set by the launcher) overrides it. */
	public static final String DEFAULT_SERVICE = "https://vanta-online.vanta-online-service.workers.dev";

	private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
	private static final Gson GSON = new Gson();
	private static volatile String token;
	private static CompletableFuture<String> signingIn;
	private static long lastBeat;
	private static volatile boolean beating;

	private Social() {}

	/** The service's address; empty when it is switched off in the launcher (-Dvanta.online=off). */
	public static String service() {
		if ("off".equals(System.getProperty("vanta.online"))) return "";
		String s = System.getProperty("vanta.service", "").trim();
		return (s.isEmpty() ? DEFAULT_SERVICE : s).replaceAll("/+$", "");
	}

	public static boolean viaLauncher() {
		return Bridge.available();
	}

	// ---------------- the calls the Friends screen makes (same answers either way) ----------------
	public static CompletableFuture<JsonElement> state() {
		if (viaLauncher()) return Bridge.get("/social");
		return call("GET", "/v1/state", null).thenApply(e -> {
			JsonObject o = e.getAsJsonObject();
			o.addProperty("connection", "online");
			return o;
		});
	}

	public static CompletableFuture<JsonElement> add(String name) {
		return viaLauncher() ? Bridge.post("/social/add", Map.of("name", name)) : request(name);
	}

	public static CompletableFuture<JsonElement> respond(String uuid, boolean accept) {
		return viaLauncher() ? Bridge.post("/social/respond", Map.of("uuid", uuid, "accept", accept))
				: call("POST", accept ? "/v1/friends/accept" : "/v1/friends/decline", Map.of("uuid", uuid));
	}

	public static CompletableFuture<JsonElement> remove(String uuid) {
		return viaLauncher() ? Bridge.post("/social/remove", Map.of("uuid", uuid)) : call("POST", "/v1/friends/remove", Map.of("uuid", uuid));
	}

	/** "Try again": the launcher otherwise waits a while between its attempts. */
	public static CompletableFuture<JsonElement> reconnect() {
		return viaLauncher() ? Bridge.post("/social/reconnect", Map.of()) : CompletableFuture.completedFuture(new JsonObject());
	}

	public static CompletableFuture<JsonElement> send(String to, String text) {
		return viaLauncher() ? Bridge.post("/social/send", Map.of("to", to, "text", text)) : call("POST", "/v1/messages/send", Map.of("to", to, "text", text));
	}

	public static CompletableFuture<JsonElement> history(String with) {
		if (viaLauncher()) return Bridge.post("/social/history", Map.of("with", with));
		return call("POST", "/v1/messages/history", Map.of("with", with)).thenCompose(h ->
				call("POST", "/v1/messages/read", Map.of("with", with)).handle((x, t) -> h));
	}

	public static void close() {
		if (viaLauncher()) Bridge.post("/social/close", Map.of());
	}

	// ---------------- online status while playing ----------------
	/** Every minute while the game runs: tells your friends you're playing (and where, if you allow it). */
	public static void tick(Minecraft mc) {
		if (viaLauncher() || beating || !com.vantaclient.config.VantaConfig.get().showOnline) return;
		long now = System.currentTimeMillis();
		if (now - lastBeat < 60_000) return;
		lastBeat = now;
		beating = true;
		String server = mc.getCurrentServer() != null ? mc.getCurrentServer().ip : null;
		JsonObject b = new JsonObject();
		b.addProperty("heartbeat", true);
		b.addProperty("state", "playing");
		b.addProperty("game", "Java " + SharedConstants.getCurrentVersion().name());
		if (server != null) b.addProperty("server", server);
		call("POST", "/v1/status", b).whenComplete((r, t) -> beating = false);
	}

	// ---------------- plumbing ----------------
	private static synchronized CompletableFuture<String> signIn() {
		if (token != null) return CompletableFuture.completedFuture(token);
		if (signingIn != null && !signingIn.isDone()) return signingIn;
		Minecraft mc = Minecraft.getInstance();
		var user = mc.getUser();
		String id = user.getProfileId().toString();
		signingIn = mc.getProfileKeyPairManager().prepareKeyPair().thenCompose(pair -> {
			if (pair.isEmpty()) throw new IllegalStateException("Mojang didn't accept this game's sign-in, so friends can't work in this session.");
			return signedProfile(id).thenCompose(profile -> raw("POST", "/v1/auth/challenge", null, null).thenCompose(ch -> {
				String serverId = ch.getAsJsonObject().get("serverId").getAsString();
				JsonObject b = new JsonObject();
				b.addProperty("name", user.getName());
				b.addProperty("serverId", serverId);
				b.add("profile", profile);
				b.add("certificate", certificate(pair.get(), serverId));
				return raw("POST", "/v1/auth/verify", null, b);
			}));
		}).thenApply(v -> token = v.getAsJsonObject().get("token").getAsString());
		return signingIn;
	}

	/** The key pair Mojang gave this account for signed chat: its public half, and our signature under the service's challenge. */
	private static JsonObject certificate(net.minecraft.world.entity.player.ProfileKeyPair pair, String challenge) {
		try {
			java.security.Signature s = java.security.Signature.getInstance("SHA256withRSA");
			s.initSign(pair.privateKey());
			s.update(("vanta-online:" + challenge).getBytes(java.nio.charset.StandardCharsets.UTF_8));
			var data = pair.publicKey().data();
			var b64 = java.util.Base64.getEncoder();
			JsonObject o = new JsonObject();
			o.addProperty("publicKey", b64.encodeToString(data.key().getEncoded()));
			o.addProperty("signature", b64.encodeToString(data.keySignature()));
			o.addProperty("expiresAt", data.expiresAt().toEpochMilli());
			o.addProperty("challenge", b64.encodeToString(s.sign()));
			return o;
		} catch (java.security.GeneralSecurityException e) {
			throw new CompletionException(e);
		}
	}

	/** A player's name and skin as Mojang signs them; the service can't ask Mojang itself. */
	private static CompletableFuture<JsonElement> signedProfile(String uuid) {
		return mojang("https://sessionserver.mojang.com/session/minecraft/profile/" + uuid.replace("-", "") + "?unsigned=false").thenApply(p -> {
			if (p != null) for (JsonElement e : p.getAsJsonArray("properties")) {
				JsonObject t = e.getAsJsonObject();
				if ("textures".equals(t.get("name").getAsString()) && t.has("signature")) return t;
			}
			throw new IllegalStateException("Mojang has no profile for this player.");
		});
	}

	private static CompletableFuture<JsonElement> request(String typed) {
		String name = typed.trim();
		if (!name.matches("[A-Za-z0-9_]{1,16}")) return CompletableFuture.failedFuture(new IllegalStateException("That isn't a valid Minecraft username"));
		return mojang("https://api.mojang.com/users/profiles/minecraft/" + name).thenCompose(p -> {
			if (p == null) throw new IllegalStateException("No Minecraft player is called " + name);
			return signedProfile(p.get("id").getAsString());
		}).thenCompose(profile -> {
			JsonObject b = new JsonObject();
			b.addProperty("name", name);
			b.add("profile", profile);
			return call("POST", "/v1/friends/request", b);
		});
	}

	/** null: Mojang doesn't know it. */
	private static CompletableFuture<JsonObject> mojang(String url) {
		return HTTP.sendAsync(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).GET().build(), HttpResponse.BodyHandlers.ofString()).thenApply(r -> {
			if (r.statusCode() == 204 || r.statusCode() == 404) return null;
			if (r.statusCode() != 200) throw new IllegalStateException("Mojang answered " + r.statusCode() + ".");
			return JsonParser.parseString(r.body()).getAsJsonObject();
		});
	}

	private static CompletableFuture<JsonElement> call(String method, String path, Object body) {
		return signIn().thenCompose(t -> raw(method, path, t, body)).exceptionallyCompose(e -> {
			// the service restarted or the sign-in ran out: sign in again once
			if (unauthorised(e)) {
				token = null;
				return signIn().thenCompose(t -> raw(method, path, t, body));
			}
			return CompletableFuture.failedFuture(e);
		});
	}

	private static boolean unauthorised(Throwable e) {
		Throwable c = e instanceof CompletionException && e.getCause() != null ? e.getCause() : e;
		return c instanceof ServiceError s && s.status == 401;
	}

	private static final class ServiceError extends RuntimeException {
		final int status;
		ServiceError(int status, String message) {
			super(message);
			this.status = status;
		}
	}

	private static CompletableFuture<JsonElement> raw(String method, String path, String auth, Object body) {
		if (service().isEmpty()) return CompletableFuture.failedFuture(new IllegalStateException("The online service is switched off in the Vanta launcher."));
		HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(service() + path)).timeout(Duration.ofSeconds(40));
		if (auth != null) b.header("Authorization", "Bearer " + auth);
		if ("GET".equals(method)) b.GET();
		else b.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body == null ? "{}" : body instanceof JsonElement j ? j.toString() : GSON.toJson(body)));
		return HTTP.sendAsync(b.build(), HttpResponse.BodyHandlers.ofString()).thenApply(r -> {
			JsonElement e;
			try {
				e = JsonParser.parseString(r.body().isBlank() ? "{}" : r.body());
			} catch (Exception x) {
				e = new JsonObject();
			}
			if (r.statusCode() != 200) {
				String msg = e.isJsonObject() && e.getAsJsonObject().has("error") ? e.getAsJsonObject().get("error").getAsString() : "The Vanta service answered " + r.statusCode() + ".";
				throw new ServiceError(r.statusCode(), msg);
			}
			return e;
		});
	}

	/** A short message for the screen. */
	public static String error(Throwable t) {
		Throwable c = t;
		while ((c instanceof CompletionException || c instanceof java.util.concurrent.ExecutionException) && c.getCause() != null) c = c.getCause();
		if (c instanceof java.net.ConnectException || c instanceof java.net.http.HttpTimeoutException || c instanceof java.io.IOException)
			return "Can't reach the Vanta online service right now.";
		String m = c.getMessage();
		return m == null || m.isBlank() ? "Something went wrong." : m;
	}
}
