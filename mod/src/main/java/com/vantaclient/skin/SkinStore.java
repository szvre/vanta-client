package com.vantaclient.skin;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.VantaClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/**
 * Skin presets shared with the Vanta launcher (its skins folder, passed as -Dvanta.skins),
 * local previews of them, and uploading a skin to the signed-in Minecraft account through
 * Mojang's official skin API (the same call minecraft.net makes).
 */
public final class SkinStore {
	private SkinStore() {}

	public record Preset(String id, String name, boolean slim, Path file) {}

	private static final Map<Path, ClientAsset.Texture> TEXTURES = new HashMap<>();
	/** Saved skins whose picture can't be read: not tried again in every frame. */
	private static final java.util.Set<Path> BROKEN = new java.util.HashSet<>();
	/** The skin just applied from Vanta, shown until the game restarts and Mojang's copy loads. */
	private static volatile PlayerSkin ownOverride;

	public static Path dir() {
		String p = System.getProperty("vanta.skins");
		if (p != null && !p.isBlank()) return Path.of(p);
		return Minecraft.getInstance().gameDirectory.toPath().resolve("config").resolve("vanta").resolve("skins");
	}

	public static boolean sharedWithLauncher() {
		String p = System.getProperty("vanta.skins");
		return p != null && !p.isBlank();
	}

	public static List<Preset> list() {
		List<Preset> out = new ArrayList<>();
		Path json = dir().resolve("presets.json");
		if (!Files.isRegularFile(json)) return out;
		try {
			JsonElement root = JsonParser.parseString(Files.readString(json, StandardCharsets.UTF_8));
			if (!root.isJsonArray()) return out;
			for (JsonElement e : root.getAsJsonArray()) {
				JsonObject o = e.getAsJsonObject();
				String file = o.get("skinFile").getAsString();
				if (file.contains("/") || file.contains("\\") || file.contains("..")) continue; // only files inside the folder
				Path f = dir().resolve(file);
				if (!Files.isRegularFile(f)) continue;
				out.add(new Preset(o.get("id").getAsString(), o.has("name") ? o.get("name").getAsString() : "Skin",
						o.has("variant") && "slim".equals(o.get("variant").getAsString()), f));
			}
		} catch (Exception e) {
			VantaClient.LOG.warn("Vanta: could not read skin presets: {}", e.toString());
		}
		return out;
	}

	/** Checks a PNG the way Mojang does: 64x64 (or legacy 64x32), at most 24 KB. */
	public static String validate(byte[] data) {
		if (data.length > 24 * 1024) return "Skin files must be 24 KB or smaller.";
		try (NativeImage img = NativeImage.read(data)) {
			if (img.getWidth() != 64 || (img.getHeight() != 64 && img.getHeight() != 32)) {
				return "Skins must be 64×64 pixels (this one is " + img.getWidth() + "×" + img.getHeight() + ").";
			}
		} catch (IOException e) {
			return "That file is not a PNG image.";
		}
		return null;
	}

	/** Copies a skin PNG into the shared presets folder (the launcher lists it too). */
	public static Preset importFile(Path src, boolean slim) throws IOException {
		byte[] data = Files.readAllBytes(src);
		String bad = validate(data);
		if (bad != null) throw new IOException(bad);
		return add(data, src.getFileName().toString().replaceFirst("(?i)\\.png$", ""), slim);
	}

	/** Adds a skin to the shared presets folder. */
	public static synchronized Preset add(byte[] data, String name, boolean slim) throws IOException {
		Files.createDirectories(dir());
		String id = UUID.randomUUID().toString();
		Path dest = dir().resolve(id + ".png");
		Files.write(dest, data);
		if (name.length() > 40) name = name.substring(0, 40);
		Path json = dir().resolve("presets.json");
		JsonArray arr = new JsonArray();
		if (Files.isRegularFile(json)) {
			try {
				JsonElement root = JsonParser.parseString(Files.readString(json, StandardCharsets.UTF_8));
				if (root.isJsonArray()) arr = root.getAsJsonArray();
			} catch (RuntimeException e) {
				// damaged: keep it aside instead of writing over the whole list
				Files.copy(json, json.resolveSibling("presets.json.unreadable"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
			}
		}
		JsonObject o = new JsonObject();
		o.addProperty("id", id);
		o.addProperty("name", name);
		o.addProperty("variant", slim ? "slim" : "classic");
		o.addProperty("skinFile", id + ".png");
		o.addProperty("created", System.currentTimeMillis());
		arr.add(o);
		Path tmp = json.resolveSibling("presets.json.tmp");
		Files.writeString(tmp, new GsonBuilder().setPrettyPrinting().create().toJson(arr), StandardCharsets.UTF_8);
		Files.move(tmp, json, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		return new Preset(id, name, slim, dest);
	}

	/** Removes a saved skin (its PNG and its entry); the skin on your account doesn't change. */
	public static synchronized void delete(Preset p) throws IOException {
		Path json = dir().resolve("presets.json");
		if (Files.isRegularFile(json)) {
			JsonArray keep = new JsonArray();
			JsonElement root = JsonParser.parseString(Files.readString(json, StandardCharsets.UTF_8));
			if (root.isJsonArray()) for (JsonElement e : root.getAsJsonArray()) {
				if (e.isJsonObject() && e.getAsJsonObject().has("id") && p.id().equals(e.getAsJsonObject().get("id").getAsString())) continue;
				keep.add(e);
			}
			Path tmp = json.resolveSibling("presets.json.tmp");
			Files.writeString(tmp, new GsonBuilder().setPrettyPrinting().create().toJson(keep), StandardCharsets.UTF_8);
			Files.move(tmp, json, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		}
		// only files inside the skins folder
		if (p.file().getParent() != null && p.file().getParent().normalize().equals(dir().normalize())) Files.deleteIfExists(p.file());
		TEXTURES.remove(p.file());
	}

	/** A preview skin for a preset (textures are loaded once and kept). */
	public static PlayerSkin preview(Preset p, boolean slim) {
		if (BROKEN.contains(p.file())) return null; // said so once already
		ClientAsset.Texture tex = TEXTURES.computeIfAbsent(p.file(), f -> {
			try (InputStream in = Files.newInputStream(f)) {
				NativeImage img = NativeImage.read(in);
				if (img.getHeight() == 32) img = upgradeLegacy(img);
				Identifier id = Identifier.fromNamespaceAndPath("vanta", "skin/" + Integer.toHexString(f.toString().hashCode()));
				Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> "vanta skin preview", img));
				return new ClientAsset.ResourceTexture(id, id);
			} catch (IOException e) {
				VantaClient.LOG.warn("Vanta: could not load skin {}: {}", f, e.toString());
				BROKEN.add(f);
				return null;
			}
		});
		if (tex == null) return null;
		return PlayerSkin.insecure(tex, null, null, slim ? PlayerModelType.SLIM : PlayerModelType.WIDE);
	}

	/** Legacy 64x32 skins: mirror the right arm and leg into the 64x64 layout, as Minecraft does. */
	private static NativeImage upgradeLegacy(NativeImage old) {
		NativeImage img = new NativeImage(64, 64, true);
		for (int y = 0; y < 32; y++) for (int x = 0; x < 64; x++) img.setPixel(x, y, old.getPixel(x, y));
		old.close();
		img.copyRect(4, 16, 16, 32, 4, 4, true, false);
		img.copyRect(8, 16, 16, 32, 4, 4, true, false);
		img.copyRect(0, 20, 24, 32, 4, 12, true, false);
		img.copyRect(4, 20, 16, 32, 4, 12, true, false);
		img.copyRect(8, 20, 8, 32, 4, 12, true, false);
		img.copyRect(12, 20, 16, 32, 4, 12, true, false);
		img.copyRect(44, 16, -8, 32, 4, 4, true, false);
		img.copyRect(48, 16, -8, 32, 4, 4, true, false);
		img.copyRect(40, 20, 0, 32, 4, 12, true, false);
		img.copyRect(44, 20, -8, 32, 4, 12, true, false);
		img.copyRect(48, 20, -16, 32, 4, 12, true, false);
		img.copyRect(52, 20, -8, 32, 4, 12, true, false);
		return img;
	}

	public static PlayerSkin ownOverride() { return ownOverride; }

	/** The skin your account just got in the launcher: worn here from now on. */
	public static void setOwn(Identifier texture, boolean slim) {
		ownOverride = PlayerSkin.insecure(new ClientAsset.ResourceTexture(texture, texture), null, null, slim ? PlayerModelType.SLIM : PlayerModelType.WIDE);
	}

	/** Another account plays now: its own skin comes from Minecraft again. */
	public static void clearOwn() {
		ownOverride = null;
		Capes.clearWorn();
	}

	/** Tells the launcher this account's skin or cape changed here, so it shows the same. */
	static void tellLauncher(java.util.UUID uuid) {
		if (com.vantaclient.online.Bridge.available()) com.vantaclient.online.Bridge.post("/skins/changed", Map.of("uuid", uuid.toString())).exceptionally(t -> null);
	}

	/**
	 * What a skin looks like, as a short text: Minecraft's servers pack the picture again, so the files
	 * differ even when it looks the same. Only pixels a player model shows count. Null if it isn't a skin.
	 */
	public static String look(byte[] png) {
		try (NativeImage img = NativeImage.read(png)) {
			if (img.getWidth() != 64) return null;
			java.util.zip.CRC32 crc = new java.util.zip.CRC32();
			long sum = 17;
			for (int v = 0; v < Math.min(64, img.getHeight()); v++) for (int u = 0; u < 64; u++) {
				int part = shown(u, v);
				if (part == 0) continue;
				int p = img.getPixel(u, v);
				p = part == 1 ? p | 0xFF000000 : p >>> 24 == 0 ? 0 : p; // the body is always solid; an empty outer pixel has no colour
				for (int i = 0; i < 32; i += 8) crc.update(p >>> i & 255);
				sum = sum * 1099511628211L + p;
			}
			return Long.toHexString(crc.getValue()) + "-" + Long.toHexString(sum);
		} catch (IOException e) {
			return null;
		}
	}

	/** Skins that were saved or put on here once: they are never saved a second time, even after you delete them. */
	private static Path seenFile() { return dir().resolve("seen.txt"); }
	private static java.util.Set<String> seen() {
		try {
			return new java.util.LinkedHashSet<>(Files.readAllLines(seenFile(), StandardCharsets.UTF_8));
		} catch (IOException e) {
			return new java.util.LinkedHashSet<>();
		}
	}
	private static synchronized void remember(byte[] png) {
		String l = look(png);
		var s = seen();
		if (l == null || !s.add(l)) return;
		try {
			Files.createDirectories(dir());
			Files.write(seenFile(), s, StandardCharsets.UTF_8);
		} catch (IOException e) {
			VantaClient.LOG.warn("Vanta: could not write {}: {}", seenFile(), e.toString());
		}
	}
	/** Accounts whose skin was put on from here since the game started. */
	private static final java.util.Set<java.util.UUID> CHANGED_HERE = java.util.concurrent.ConcurrentHashMap.newKeySet();

	/** What a skin's pixel is for: 0 unused, 1 body, 2 outer layer (hat, jacket, sleeves...). */
	private static int shown(int u, int v) {
		if (v < 16) return v < 8 && (u % 32 < 8 || u % 32 >= 24) ? 0 : u < 32 ? 1 : 2;
		if (v < 48) {
			boolean top = v % 16 < 4;
			boolean leg = top ? u >= 4 && u < 12 : u < 16, body = top ? u >= 20 && u < 36 : u >= 16 && u < 40, arm = top ? u >= 44 && u < 52 : u >= 40 && u < 56;
			return leg || body || arm ? v < 32 ? 1 : 2 : 0;
		}
		return v < 52 && (u % 16 < 4 || u % 16 >= 12) ? 0 : u >= 16 && u < 48 ? 1 : 2;
	}

	/**
	 * Keeps a skin that didn't come from here (set on minecraft.net, say) as a saved skin, once, so
	 * applying another one never loses it. Reads it from Mojang's public profile.
	 */
	static void saveCurrent(java.util.UUID uuid) throws Exception {
		if (CHANGED_HERE.contains(uuid)) return;
		HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
		HttpResponse<String> prof = http.send(HttpRequest.newBuilder(URI.create("https://sessionserver.mojang.com/session/minecraft/profile/" + uuid.toString().replace("-", "")))
				.timeout(Duration.ofSeconds(10)).GET().build(), HttpResponse.BodyHandlers.ofString());
		if (prof.statusCode() != 200) return;
		JsonObject o = JsonParser.parseString(prof.body()).getAsJsonObject();
		for (JsonElement e : o.getAsJsonArray("properties")) {
			JsonObject prop = e.getAsJsonObject();
			if (!"textures".equals(prop.get("name").getAsString())) continue;
			JsonObject tex = JsonParser.parseString(new String(java.util.Base64.getDecoder().decode(prop.get("value").getAsString()), StandardCharsets.UTF_8))
					.getAsJsonObject().getAsJsonObject("textures");
			if (tex == null || !tex.has("SKIN")) return;
			JsonObject skin = tex.getAsJsonObject("SKIN");
			URI url = URI.create(skin.get("url").getAsString().replaceFirst("^http:", "https:"));
			if (!"textures.minecraft.net".equals(url.getHost())) return;
			boolean slim = skin.has("metadata") && "slim".equals(skin.getAsJsonObject("metadata").get("model").getAsString());
			byte[] png = http.send(HttpRequest.newBuilder(url).timeout(Duration.ofSeconds(10)).GET().build(), HttpResponse.BodyHandlers.ofByteArray()).body();
			if (validate(png) != null) return;
			String look = look(png);
			if (seen().contains(look)) return;
			for (Preset p : list()) if (look.equals(look(Files.readAllBytes(p.file())))) return; // already saved
			String when = java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("d MMM HH:mm"));
			add(png, "Skin before " + when, slim);
			remember(png);
			return;
		}
	}

	/**
	 * Uploads the skin to the account you are playing on (POST /minecraft/profile/skins with the
	 * game's own session token). Returns null on success or an error message.
	 */
	public static CompletableFuture<String> apply(Preset p, boolean slim) {
		Minecraft mc = Minecraft.getInstance();
		String token = mc.getUser().getAccessToken();
		java.util.UUID uuid = mc.getUser().getProfileId();
		return CompletableFuture.supplyAsync(() -> {
			try {
				saveCurrent(uuid);
			} catch (Exception e) {
				VantaClient.LOG.warn("Vanta: could not save the current skin first: {}", e.toString());
			}
			try {
				byte[] png = Files.readAllBytes(p.file());
				String bad = validate(png);
				if (bad != null) return bad;
				String boundary = "----vanta" + UUID.randomUUID().toString().replace("-", "");
				ByteArrayOutputStream body = new ByteArrayOutputStream();
				String head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"variant\"\r\n\r\n" + (slim ? "slim" : "classic") + "\r\n"
						+ "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"skin.png\"\r\nContent-Type: image/png\r\n\r\n";
				body.write(head.getBytes(StandardCharsets.UTF_8));
				body.write(png);
				body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
				HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.minecraftservices.com/minecraft/profile/skins"))
						.timeout(Duration.ofSeconds(20))
						.header("Authorization", "Bearer " + token)
						.header("Content-Type", "multipart/form-data; boundary=" + boundary)
						.POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
						.build();
				HttpResponse<String> res = HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.ofString());
				int s = res.statusCode();
				if (s == 200 || s == 204) {
					CHANGED_HERE.add(uuid);
					remember(png);
					return null;
				}
				if (s == 401) return "Your sign-in has expired. Start the game from the Vanta launcher again.";
				if (s == 429) return "Mojang says too many skin changes. Wait a minute and try again.";
				if (s == 400) return "Mojang refused this skin file.";
				return "Mojang's skin service answered HTTP " + s + ".";
			} catch (Exception e) {
				return "Could not reach Mojang's skin service (" + e.getClass().getSimpleName() + ").";
			}
		}).thenApply(err -> {
			if (err == null) {
				mc.execute(() -> ownOverride = preview(p, slim));
				tellLauncher(uuid);
			}
			return err;
		});
	}
}
