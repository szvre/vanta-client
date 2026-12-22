package com.vantaclient.skin;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;

/**
 * Capes: the official ones your Minecraft account owns (Mojang's profile API, with the game's own
 * sign-in; everyone sees the one you choose), and Vanta capes (PNG files only you see).
 */
public final class Capes {
	private Capes() {}

	public record Official(String id, String alias, String url, boolean active) {}
	public record Local(String name, Path file) {}

	private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
	private static final String PROFILE = "https://api.minecraftservices.com/minecraft/profile";

	/** Official capes of the account you are playing on. */
	public static CompletableFuture<List<Official>> official() {
		String token = Minecraft.getInstance().getUser().getAccessToken();
		HttpRequest req = HttpRequest.newBuilder(URI.create(PROFILE)).timeout(Duration.ofSeconds(15)).header("Authorization", "Bearer " + token).GET().build();
		return HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).thenApply(r -> {
			if (r.statusCode() == 401) throw new RuntimeException("Your sign-in can't be used for capes (start the game from a launcher you're signed in to).");
			if (r.statusCode() != 200) throw new RuntimeException("Mojang's profile service answered " + r.statusCode() + ".");
			JsonObject o = JsonParser.parseString(r.body()).getAsJsonObject();
			List<Official> out = new ArrayList<>();
			if (o.has("capes")) for (JsonElement e : o.getAsJsonArray("capes")) {
				JsonObject c = e.getAsJsonObject();
				out.add(new Official(c.get("id").getAsString(), c.has("alias") ? c.get("alias").getAsString() : "Cape", c.get("url").getAsString(),
						"ACTIVE".equalsIgnoreCase(c.get("state").getAsString())));
			}
			return out;
		});
	}

	/** Shows an official cape (null hides your cape). Returns null on success or an error message. */
	public static CompletableFuture<String> setOfficial(String capeId) {
		String token = Minecraft.getInstance().getUser().getAccessToken();
		java.util.UUID uuid = Minecraft.getInstance().getUser().getProfileId();
		HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(PROFILE + "/capes/active")).timeout(Duration.ofSeconds(15)).header("Authorization", "Bearer " + token);
		HttpRequest req = capeId == null ? b.DELETE().build()
				: b.header("Content-Type", "application/json").PUT(HttpRequest.BodyPublishers.ofString("{\"capeId\":\"" + capeId.replaceAll("[^A-Za-z0-9-]", "") + "\"}")).build();
		return HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).handle((r, t) -> {
			if (t != null) return "Could not reach Mojang's profile service.";
			int s = r.statusCode();
			if (s == 200 || s == 204) {
				SkinStore.tellLauncher(uuid);
				return null;
			}
			if (s == 401) return "Your sign-in has expired. Start the game from the Vanta launcher again.";
			if (s == 429) return "Mojang says too many changes. Wait a minute and try again.";
			return "Mojang answered HTTP " + s + ".";
		});
	}

	private static volatile boolean officialChanged;
	private static volatile net.minecraft.core.ClientAsset.Texture officialNow;

	/** Records the official cape just worn (null = none) so previews show it straight away. */
	public static void officialWorn(net.minecraft.resources.Identifier tex) {
		officialNow = tex == null ? null : new net.minecraft.core.ClientAsset.ResourceTexture(tex, tex);
		officialChanged = true;
	}

	static void clearWorn() {
		officialNow = null;
		officialChanged = false;
	}

	public static boolean officialChanged() { return officialChanged; }
	public static net.minecraft.core.ClientAsset.Texture officialNow() { return officialNow; }

	// ---------------- Vanta capes (only you see them) ----------------
	public static Path dir() {
		return VantaConfig.dir().resolve("capes");
	}

	public static List<Local> local() {
		List<Local> out = new ArrayList<>();
		Path d = dir();
		if (!Files.isDirectory(d)) return out;
		try (Stream<Path> s = Files.list(d)) {
			s.filter(p -> p.getFileName().toString().toLowerCase(java.util.Locale.ROOT).endsWith(".png")).sorted().forEach(p -> {
				String n = p.getFileName().toString();
				out.add(new Local(n.substring(0, n.length() - 4), p));
			});
		} catch (Exception ignored) {
		}
		return out;
	}

	/** Copies a PNG cape (64x32 or a multiple) into the Vanta capes folder. */
	public static Local importFile(Path src) throws Exception {
		byte[] data = Files.readAllBytes(src);
		if (data.length > 2_000_000) throw new IllegalArgumentException("That file is too big for a cape.");
		try (var img = com.mojang.blaze3d.platform.NativeImage.read(new java.io.ByteArrayInputStream(data))) {
			int w = img.getWidth(), h = img.getHeight();
			if (w < 64 || w * 2 != h * 4 && w != h * 2) throw new IllegalArgumentException("A cape must be 64x32 (or 128x64, 256x128…).");
		}
		Files.createDirectories(dir());
		String base = src.getFileName().toString().replaceAll("(?i)\\.png$", "").replaceAll("[^A-Za-z0-9 _-]", "").trim();
		if (base.isEmpty()) base = "cape";
		Path dest = dir().resolve(base + ".png");
		for (int i = 2; Files.exists(dest); i++) dest = dir().resolve(base + " " + i + ".png");
		Files.write(dest, data);
		return new Local(dest.getFileName().toString().replaceAll("\\.png$", ""), dest);
	}

	/** Wears a Vanta cape (null takes it off). Only you see it. */
	public static void wearLocal(Local c) throws Exception {
		Path target = VantaConfig.dir().resolve("local-cape.png");
		if (c == null) {
			Files.deleteIfExists(target);
		} else {
			Files.createDirectories(target.getParent());
			Files.copy(c.file(), target, StandardCopyOption.REPLACE_EXISTING);
			VantaConfig.get().localCape = true;
		}
		VantaClient.reloadCape();
		VantaConfig.get().save();
	}

	public static boolean wearingLocal() {
		return VantaConfig.get().localCape && Files.isRegularFile(VantaConfig.dir().resolve("local-cape.png"));
	}
}
