package com.vantaclient.online;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.vantaclient.VantaClient;
import com.vantaclient.screen.WardrobeScreen;
import com.vantaclient.skin.Capes;
import com.vantaclient.skin.SkinStore;
import com.vantaclient.util.Heads;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.network.chat.Component;

import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Listens to the Vanta launcher that started this game: skins and capes changed there show here
 * straight away, and "Join" in the launcher works while Minecraft is already open. One waiting
 * request to 127.0.0.1 on its own thread; nothing runs when the game was started another way.
 */
public final class LauncherLink {
	private LauncherLink() {}

	private static final String INSTANCE = System.getProperty("vanta.instance", "");

	public static void start() {
		if (!Bridge.available()) return;
		Thread t = new Thread(LauncherLink::run, "Vanta launcher link");
		t.setDaemon(true);
		t.setPriority(Thread.MIN_PRIORITY);
		t.start();
	}

	private static void run() {
		long since = 0;
		while (true) {
			try {
				JsonObject o = Bridge.post("/events", Map.of("instance", INSTANCE, "since", since)).get().getAsJsonObject();
				since = o.get("last").getAsLong();
				for (JsonElement e : o.getAsJsonArray("events")) handle(e.getAsJsonObject());
			} catch (InterruptedException e) {
				return;
			} catch (Exception e) {
				// the launcher was closed, or is an older one: look again now and then
				since = 0;
				try {
					Thread.sleep(15000);
				} catch (InterruptedException ie) {
					return;
				}
			}
		}
	}

	private static String str(JsonObject o, String k) {
		return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : null;
	}

	private static void handle(JsonObject e) {
		Minecraft mc = Minecraft.getInstance();
		switch (String.valueOf(str(e, "type"))) {
			case "skin" -> {
				UUID id = Accounts.parseUuid(str(e, "uuid"));
				if (!id.equals(mc.getUser().getProfileId())) return;
				String skin = str(e, "skinUrl"), cape = str(e, "capeUrl");
				boolean slim = e.has("slim") && e.get("slim").getAsBoolean();
				if (skin != null) texture(skin, 20, t -> SkinStore.setOwn(t, slim));
				if (cape == null) mc.execute(() -> Capes.officialWorn(null));
				else texture(cape, 20, Capes::officialWorn);
			}
			case "presets" -> mc.execute(WardrobeScreen::presetsChanged);
			case "join" -> {
				if (INSTANCE.equals(str(e, "instance"))) mc.execute(() -> join(mc, str(e, "address"), str(e, "name")));
			}
			default -> { }
		}
	}

	/** Loads a Minecraft texture (in the background) and hands it over on the render thread. */
	private static void texture(String url, int tries, Consumer<net.minecraft.resources.Identifier> then) {
		Minecraft.getInstance().execute(() -> {
			net.minecraft.resources.Identifier id = Heads.get(url);
			if (id != null) then.accept(id);
			else if (tries > 0) java.util.concurrent.CompletableFuture.delayedExecutor(300, java.util.concurrent.TimeUnit.MILLISECONDS).execute(() -> texture(url, tries - 1, then));
		});
	}

	private static void join(Minecraft mc, String address, String name) {
		if (address == null || !ServerAddress.isValidAddress(address)) return;
		VantaClient.LOG.info("Vanta: the launcher asked to join {}", address);
		if (mc.level != null) com.vantaclient.compat.World.leave(mc, Component.literal("Joining " + name));
		ConnectScreen.startConnecting(new TitleScreen(), mc, ServerAddress.parseString(address), new ServerData(name == null ? "Server" : name, address, ServerData.Type.OTHER), false, null);
	}
}
