package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.vantaclient.VantaClient;
import com.vantaclient.hud.Hud;
import com.vantaclient.online.Accounts;
import com.vantaclient.online.Bridge;
import com.vantaclient.util.Heads;
import com.vantaclient.util.Ui;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/** Who you're playing as, switching between your Vanta accounts, and a few useful facts. */
public final class AccountScreen extends Screen {
	private record Acc(String id, String name, String skinUrl, boolean needsReauth) {}

	private final Screen parent;
	private List<Acc> accounts;
	private String activeId;
	private String status = "";
	private int statusColor = Ui.MUTED;
	private String busy;
	private int px, py, pw, ph;
	private static final int ROW = 30;

	public AccountScreen(Screen parent) {
		super(Component.literal("Account"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		pw = Math.min(420, width - 24);
		ph = Math.min(300, height - 24);
		px = (width - pw) / 2;
		py = (height - ph) / 2;
		if (accounts == null) load();
	}

	private void load() {
		if (!Bridge.available()) return;
		Bridge.get("/accounts").thenAccept(e -> minecraft.execute(() -> {
			JsonObject o = e.getAsJsonObject();
			activeId = o.has("activeId") && !o.get("activeId").isJsonNull() ? o.get("activeId").getAsString() : null;
			List<Acc> l = new ArrayList<>();
			for (JsonElement a : o.getAsJsonArray("accounts")) {
				JsonObject j = a.getAsJsonObject();
				l.add(new Acc(j.get("id").getAsString(), j.get("name").getAsString(), j.has("skinUrl") ? j.get("skinUrl").getAsString() : null, j.has("needsReauth") && j.get("needsReauth").getAsBoolean()));
			}
			accounts = l;
		})).exceptionally(t -> {
			minecraft.execute(() -> setStatus(Bridge.error(t), Ui.BAD));
			return null;
		});
	}

	private boolean isCurrent(Acc a) {
		return a.id.replace("-", "").equalsIgnoreCase(minecraft.getUser().getProfileId().toString().replace("-", ""));
	}

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (minecraft.level == null) super.renderBackground(g, mx, my, d);
		else renderBlurredBackground(g);
		g.fill(0, 0, width, height, 0x88050507);
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		super.render(g, mx, my, delta);
		Frame.draw(g, px, py, pw, ph, "circle-user", "Account", null, mx, my);
		int x = px + 16, y = py + Frame.HEAD + 14;

		// you
		var user = minecraft.getUser();
		Ui.round(g, x, y, pw - 32, 52, 8, 0xFF141418);
		PlayerFaceRenderer.draw(g, TitleLayout.ownSkin().get(), x + 10, y + 10, 32);
		Ui.textBold(g, user.getName(), x + 52, y + 12, Ui.TEXT);
		Ui.text(g, "Playing now", x + 52 + Ui.widthBold(user.getName()) + 8, y + 12, Ui.OK);
		Ui.text(g, Ui.clip(user.getProfileId().toString(), pw - 110), x + 52, y + 28, Ui.MUTED);
		y += 62;

		// facts
		String launcher = VantaClient.LAUNCHER_VERSION != null ? "Vanta " + VantaClient.LAUNCHER_VERSION : "Not started from Vanta";
		long mods = FabricLoader.getInstance().getAllMods().stream().filter(m -> !m.getMetadata().getId().matches("java|minecraft|fabricloader|mixinextras|fabric-.*")).count();
		String server = minecraft.getCurrentServer() != null ? minecraft.getCurrentServer().ip : minecraft.hasSingleplayerServer() ? "Singleplayer" : "Not in a world";
		String[][] facts = {{"Launcher", launcher}, {"Mods", String.valueOf(mods)}, {"World", server},
				{"This session", minecraft.level != null ? Hud.formatDuration(Hud.sessionMillis()) : "–"}};
		int colW = (pw - 32) / 2;
		for (int i = 0; i < facts.length; i++) {
			int fx = x + (i % 2) * colW, fy = y + (i / 2) * 24;
			Ui.text(g, facts[i][0], fx, fy, Ui.MUTED);
			Ui.text(g, Ui.clip(facts[i][1], colW - 8), fx, fy + 11, Ui.TEXT_2);
		}
		y += 54;

		// switch accounts
		Ui.textBold(g, "Switch account", x, y, Ui.TEXT);
		y += 14;
		int listH = py + ph - 26 - y;
		if (!Bridge.available()) {
			Ui.wrap(g, "Account switching works when Minecraft is started from the Vanta launcher, which keeps your sign-ins.", x, y + 2, pw - 32, Ui.MUTED);
		} else if (accounts == null) {
			Ui.text(g, "Loading…", x, y + 4, Ui.MUTED);
		} else {
			g.enableScissor(x, y, x + pw - 32, y + listH);
			for (int i = 0; i < accounts.size(); i++) {
				Acc a = accounts.get(i);
				int ry = y + i * ROW;
				boolean cur = isCurrent(a);
				boolean hv = Ui.inside(mx, my, x, ry, pw - 32, ROW - 4);
				Ui.round(g, x, ry, pw - 32, ROW - 4, 6, cur ? Ui.alpha(Ui.accent(), 0x22) : hv ? 0xFF1A1A20 : 0xFF141418);
				Heads.draw(g, a.skinUrl, x + 6, ry + 5, 16);
				Ui.text(g, a.name, x + 30, ry + 9, Ui.TEXT);
				int bx = x + pw - 32 - 76;
				if (cur) Ui.text(g, "In use", bx + 76 - 8 - Ui.width("In use"), ry + 9, Ui.OK);
				else if (a.needsReauth) Ui.text(g, "Sign in again in Vanta", bx + 76 - 8 - Ui.width("Sign in again in Vanta"), ry + 9, Ui.MUTED);
				else {
					boolean bh = Ui.inside(mx, my, bx, ry + 3, 70, 20);
					String label = a.id.equals(busy) ? "Switching…" : "Switch";
					Ui.iconButton(g, bx, ry + 3, 70, 20, "arrow-left-right", label, minecraft.level == null, bh);
				}
			}
			g.disableScissor();
			if (accounts.isEmpty()) Ui.text(g, "No accounts in Vanta yet.", x, y + 4, Ui.MUTED);
		}
		String foot = !status.isEmpty() ? status : minecraft.level != null ? "Leave the world to switch accounts." : "Add or remove accounts in the Vanta launcher.";
		Ui.text(g, Ui.clip(foot, pw - 32), x, py + ph - 18, status.isEmpty() ? Ui.MUTED : statusColor);
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		if (Frame.closeHit(mx, my, px, py, pw)) { onClose(); return true; }
		if (accounts != null && busy == null && minecraft.level == null) {
			int x = px + 16, y = py + Frame.HEAD + 14 + 62 + 54 + 14;
			for (int i = 0; i < accounts.size(); i++) {
				Acc a = accounts.get(i);
				int bx = x + pw - 32 - 76, ry = y + i * ROW;
				if (!isCurrent(a) && !a.needsReauth && Ui.inside(mx, my, bx, ry + 3, 70, 20)) {
					busy = a.id;
					setStatus("Signing in as " + a.name + "…", Ui.TEXT_2);
					Accounts.switchTo(a.id).thenAccept(name -> minecraft.execute(() -> {
						busy = null;
						activeId = a.id;
						setStatus("You're now playing as " + name + ".", Ui.OK);
					})).exceptionally(t -> {
						minecraft.execute(() -> { busy = null; setStatus(Bridge.error(t), Ui.BAD); });
						return null;
					});
					return true;
				}
			}
		}
		return super.mouseClicked(ev, dbl);
	}

	private void setStatus(String s, int c) {
		status = s;
		statusColor = c;
	}

	@Override
	public boolean keyPressed(net.minecraft.client.input.KeyEvent ev) {
		if (Keys.of(ev) == 344) { onClose(); return true; }
		return super.keyPressed(ev);
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override public boolean isPauseScreen() { return false; }
}
