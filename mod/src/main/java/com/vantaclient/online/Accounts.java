package com.vantaclient.online;

import com.google.gson.JsonObject;
import com.mojang.authlib.minecraft.UserApiService;
import com.vantaclient.VantaClient;
import com.vantaclient.compat.Auth;
import com.vantaclient.mixin.MinecraftAccessor;
import net.minecraft.client.Minecraft;
import net.minecraft.client.User;
import net.minecraft.client.multiplayer.ProfileKeyPairManager;
import net.minecraft.client.multiplayer.chat.report.ReportEnvironment;
import net.minecraft.client.multiplayer.chat.report.ReportingContext;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/** In-game account switching: the launcher refreshes the account's token, the game swaps to it. */
public final class Accounts {
	private Accounts() {}

	public static UUID parseUuid(String s) {
		String h = s.replace("-", "");
		return new UUID(Long.parseUnsignedLong(h.substring(0, 16), 16), Long.parseUnsignedLong(h.substring(16), 16));
	}

	/** Switches to a launcher account. Only on the title screen (not in a world). */
	public static CompletableFuture<String> switchTo(String accountId) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.level != null) return CompletableFuture.failedFuture(new IllegalStateException("Leave the world first to switch accounts."));
		// Vanta asks the player to confirm in its own window, so the game steps aside meanwhile
		com.vantaclient.util.Ui.minimizeGame();
		return Bridge.post("/accounts/session", Map.of("id", accountId)).whenComplete((ok, err) -> com.vantaclient.util.Ui.restoreGame()).thenCompose(e -> {
			JsonObject o = e.getAsJsonObject();
			String name = o.get("name").getAsString();
			UUID uuid = parseUuid(o.get("uuid").getAsString());
			String token = o.get("accessToken").getAsString();
			String xuid = o.has("xuid") ? o.get("xuid").getAsString() : "";
			return CompletableFuture.supplyAsync(() -> {
				apply(mc, new User(name, uuid, token, xuid.isEmpty() ? Optional.empty() : Optional.of(xuid), Optional.empty()));
				return name;
			}, mc);
		});
	}

	/** Swaps every account-bound service Minecraft keeps (chat signing keys, profile, reporting). */
	public static void apply(Minecraft mc, User user) {
		MinecraftAccessor acc = (MinecraftAccessor) mc;
		UserApiService api = Auth.userApi(mc, user.getAccessToken());
		acc.vanta$setUser(user);
		acc.vanta$setUserApiService(api);
		acc.vanta$setUserPropertiesFuture(CompletableFuture.supplyAsync(() -> {
			try {
				return api.fetchProperties();
			} catch (Exception ex) {
				return UserApiService.OFFLINE_PROPERTIES;
			}
		}));
		acc.vanta$setProfileKeyPairManager(ProfileKeyPairManager.create(api, user, mc.gameDirectory.toPath()));
		acc.vanta$setReportingContext(ReportingContext.create(ReportEnvironment.local(), api));
		UUID id = user.getProfileId();
		acc.vanta$setProfileFuture(CompletableFuture.supplyAsync(() -> mc.services().sessionService().fetchProfile(id, true)));
		VantaClient.LOG.info("Vanta: switched account to {}", user.getName());
	}
}
