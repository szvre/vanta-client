package com.vantaclient.online;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * Talks to the Vanta launcher that started this game (accounts, capes, friends). The launcher
 * passes its private local address as -Dvanta.bridge and a secret in VANTA_BRIDGE_TOKEN; when
 * the game was started some other way, {@link #available()} is false.
 */
public final class Bridge {
	private Bridge() {}

	private static final String URL = System.getProperty("vanta.bridge", "").replaceAll("/+$", "");
	private static final String TOKEN = System.getenv().getOrDefault("VANTA_BRIDGE_TOKEN", "");
	private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
	private static final Gson GSON = new Gson();

	public static boolean available() {
		return URL.startsWith("http://127.0.0.1:") && !TOKEN.isEmpty();
	}

	public static CompletableFuture<JsonElement> get(String path) {
		return send(HttpRequest.newBuilder(URI.create(URL + path)).GET());
	}

	public static CompletableFuture<JsonElement> post(String path, Object body) {
		return send(HttpRequest.newBuilder(URI.create(URL + path)).POST(HttpRequest.BodyPublishers.ofString(GSON.toJson(body))).header("Content-Type", "application/json"));
	}

	private static CompletableFuture<JsonElement> send(HttpRequest.Builder b) {
		if (!available()) return CompletableFuture.failedFuture(new IllegalStateException("Start Minecraft from the Vanta launcher to use this."));
		HttpRequest req = b.header("X-Vanta-Token", TOKEN).timeout(Duration.ofSeconds(120)).build();
		return HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).thenApply(r -> {
			JsonElement e = r.body().isEmpty() ? new JsonObject() : JsonParser.parseString(r.body());
			if (r.statusCode() != 200) {
				String msg = e.isJsonObject() && e.getAsJsonObject().has("error") ? e.getAsJsonObject().get("error").getAsString() : "The launcher answered " + r.statusCode();
				throw new RuntimeException(msg);
			}
			return e;
		});
	}

	/** The message of a failed future, without Java's wrapper prefixes. */
	public static String error(Throwable t) {
		while (t.getCause() != null && (t instanceof java.util.concurrent.CompletionException || t.getMessage() == null)) t = t.getCause();
		String m = t.getMessage();
		if (t instanceof java.net.ConnectException) return "The Vanta launcher isn't running.";
		return m == null ? t.getClass().getSimpleName() : m;
	}
}
