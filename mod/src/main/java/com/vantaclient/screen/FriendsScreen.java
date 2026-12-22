package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.vantaclient.online.Social;
import com.vantaclient.util.Heads;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Friends in game: who's online and playing what, requests, adding by username, and chat. */
public final class FriendsScreen extends Screen {
	private record Friend(String uuid, String name, String skinUrl, boolean online, String state, String game, String server, int unread) {}
	private record Req(String uuid, String name, String skinUrl) {}
	private record Msg(String id, String from, String text, long at) {}

	private final Screen parent;
	private String connection = "loading", error;
	private List<Friend> friends = new ArrayList<>();
	private List<Req> incoming = new ArrayList<>();
	private String meName;
	private String selected;
	private List<Msg> chat;
	private String chatFor;
	private int chatScroll;
	private String status = "";
	private int statusColor = Ui.MUTED;
	private long lastPoll;
	private boolean polling;

	private final TextBox add = new TextBox("Add a friend by username", 16, c -> Character.isLetterOrDigit(c) || c == '_');
	private final TextBox message = new TextBox("Message", 500, c -> c >= 32);
	private int px, py, pw, ph, listW = 150;

	public FriendsScreen(Screen parent) {
		super(Component.literal("Friends"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		pw = Math.min(600, width - 24);
		ph = Math.min(340, height - 24);
		px = (width - pw) / 2;
		py = (height - ph) / 2;
		listW = Math.max(130, pw / 3);
	}

	// ---------------- data ----------------
	private static String s(JsonObject o, String k) {
		return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : null;
	}

	private void poll() {
		if (polling) return;
		polling = true;
		lastPoll = System.currentTimeMillis();
		if (connection == null) connection = "connecting";
		Social.state().thenAccept(e -> minecraft.execute(() -> {
			polling = false;
			JsonObject o = e.getAsJsonObject();
			connection = s(o, "connection");
			error = s(o, "error");
			meName = o.has("me") && o.get("me").isJsonObject() ? s(o.getAsJsonObject("me"), "name") : null;
			List<Friend> fl = new ArrayList<>();
			for (JsonElement f : o.getAsJsonArray("friends")) {
				JsonObject j = f.getAsJsonObject();
				fl.add(new Friend(s(j, "uuid"), s(j, "name"), s(j, "skinUrl"), j.get("online").getAsBoolean(), s(j, "state"), s(j, "game"), s(j, "server"), j.has("unread") ? j.get("unread").getAsInt() : 0));
			}
			friends = fl;
			List<Req> rl = new ArrayList<>();
			for (JsonElement r : o.getAsJsonArray("incoming")) {
				JsonObject j = r.getAsJsonObject();
				rl.add(new Req(s(j, "uuid"), s(j, "name"), s(j, "skinUrl")));
			}
			incoming = rl;
			if (selected == null && !friends.isEmpty()) select(friends.get(0).uuid);
			if (selected != null) refreshChat();
		})).exceptionally(t -> {
			minecraft.execute(() -> { polling = false; connection = "error"; error = Social.error(t); });
			return null;
		});
	}

	private void select(String uuid) {
		selected = uuid;
		chat = null;
		chatScroll = 0;
		refreshChat();
	}

	private void refreshChat() {
		String want = selected;
		Social.history(want).thenAccept(e -> minecraft.execute(() -> {
			if (!want.equals(selected)) return;
			List<Msg> l = new ArrayList<>();
			JsonArray arr = e.getAsJsonObject().getAsJsonArray("messages");
			for (JsonElement m : arr) {
				JsonObject j = m.getAsJsonObject();
				l.add(new Msg(s(j, "id"), s(j, "from"), s(j, "text"), j.get("at").getAsLong()));
			}
			chat = l;
			chatFor = want;
		}));
	}

	private Friend friend() {
		for (Friend f : friends) if (f.uuid.equals(selected)) return f;
		return null;
	}

	// ---------------- render ----------------
	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (minecraft.level == null) super.renderBackground(g, mx, my, d);
		else renderBlurredBackground(g);
		g.fill(0, 0, width, height, 0x88050507);
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		if (System.currentTimeMillis() - lastPoll > 2500) poll();
		super.render(g, mx, my, delta);
		int online = 0;
		for (Friend f : friends) if (f.online) online++;
		Frame.draw(g, px, py, pw, ph, "users", "Friends", friends.isEmpty() ? null : online + " of " + friends.size() + " online", mx, my);

		int x = px + 12, y = py + Frame.HEAD + 10;
		if (!"online".equals(connection)) {
			String msg = "loading".equals(connection) ? "Loading…" : "connecting".equals(connection) ? "Connecting to Vanta's friends service…" :
					"unconfigured".equals(connection) ? "Vanta's friends service isn't set up in this copy of Vanta." :
							"no-account".equals(connection) ? "Sign in with a Microsoft account in the Vanta launcher to use friends." : (error != null ? error : "Offline");
			Ui.wrap(g, msg, x + 4, y + 6, pw - 40, "error".equals(connection) ? Ui.BAD : Ui.MUTED);
			return;
		}

		// left: add + list
		add.bounds(x, y, listW - 4);
		add.render(g);
		int ly = y + 28;
		int listBottom = py + ph - 12;
		g.enableScissor(x, ly, x + listW, listBottom);
		for (Req r : incoming) {
			Ui.round(g, x, ly, listW - 4, 26, 6, 0xFF17171D);
			Heads.draw(g, r.skinUrl, x + 6, ly + 5, 16);
			Ui.text(g, Ui.clip(r.name, listW - 80), x + 28, ly + 9, Ui.TEXT);
			boolean ah = Ui.inside(mx, my, x + listW - 52, ly + 4, 20, 18), dh = Ui.inside(mx, my, x + listW - 28, ly + 4, 20, 18);
			Ui.round(g, x + listW - 52, ly + 4, 20, 18, 5, ah ? Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.15f) : Ui.accent());
			Ui.icon(g, "check", x + listW - 47, ly + 8, 10, 0xFF0B0B10);
			Ui.round(g, x + listW - 28, ly + 4, 20, 18, 5, dh ? 0xFF2C2C35 : 0xFF202027);
			Ui.icon(g, "x", x + listW - 23, ly + 8, 10, Ui.TEXT_2);
			ly += 30;
		}
		if (friends.isEmpty() && incoming.isEmpty()) Ui.wrap(g, "No friends yet. Type a friend's Minecraft username above and press Enter.", x + 2, ly + 2, listW - 8, Ui.MUTED);
		for (Friend f : friends) {
			boolean sel = f.uuid.equals(selected);
			boolean hv = Ui.inside(mx, my, x, ly, listW - 4, 30);
			if (sel) Ui.round(g, x, ly, listW - 4, 30, 6, Ui.alpha(Ui.accent(), 0x26));
			else if (hv) Ui.round(g, x, ly, listW - 4, 30, 6, 0x12FFFFFF);
			Heads.draw(g, f.skinUrl, x + 6, ly + 7, 16);
			int dot = !f.online ? 0xFF55555F : "playing".equals(f.state) ? Ui.accent() : Ui.OK;
			Ui.round(g, x + 18, ly + 19, 7, 7, 3, 0xFF0C0C10);
			Ui.round(g, x + 19, ly + 20, 5, 5, 2, dot);
			Ui.text(g, Ui.clip(f.name, listW - 50), x + 28, ly + 5, f.online ? Ui.TEXT : Ui.TEXT_2);
			Ui.text(g, Ui.clip(statusLine(f), listW - 36), x + 28, ly + 17, Ui.MUTED);
			if (f.unread > 0) {
				String u = f.unread > 9 ? "9+" : String.valueOf(f.unread);
				int uw = Math.max(12, Ui.width(u) + 6);
				Ui.round(g, x + listW - 10 - uw, ly + 9, uw, 12, 6, Ui.accent());
				Ui.text(g, u, x + listW - 10 - uw + (uw - Ui.width(u)) / 2, ly + 11, 0xFF0B0B10);
			}
			ly += 32;
		}
		g.disableScissor();
		Ui.rect(g, x + listW + 4, py + Frame.HEAD + 1, 1, ph - Frame.HEAD - 2, 0xFF1F1F26);

		// right: chat
		int cx = x + listW + 14, cw = px + pw - 12 - cx;
		Friend f = friend();
		if (f == null) {
			Ui.icon(g, "message-square", cx + cw / 2 - 8, py + ph / 2 - 14, 16, 0xFF3A3A44);
			String t = "Pick a friend to chat";
			Ui.text(g, t, cx + (cw - Ui.width(t)) / 2, py + ph / 2 + 6, Ui.MUTED);
		} else {
			Ui.textBold(g, f.name, cx, y + 2, Ui.TEXT);
			String sl = statusLine(f) + (f.server != null ? " · " + f.server : "");
			Ui.text(g, Ui.clip(sl, cw), cx, y + 14, Ui.MUTED);
			int top = y + 30, bottom = py + ph - 40;
			Ui.round(g, cx, top - 2, cw, bottom - top + 4, 8, 0xFF111115);
			g.enableScissor(cx, top, cx + cw, bottom);
			if (chat == null || !selected.equals(chatFor)) Ui.text(g, "Loading…", cx + 8, top + 6, Ui.MUTED);
			else if (chat.isEmpty()) Ui.text(g, "No messages yet. Say hi!", cx + 8, top + 6, Ui.MUTED);
			else {
				// lay out bottom-up
				List<int[]> boxes = new ArrayList<>();
				List<List<net.minecraft.util.FormattedCharSequence>> lines = new ArrayList<>();
				int maxW = (int) (cw * 0.72f);
				int total = 0;
				for (Msg m : chat) {
					var ls = font.split(Ui.t(m.text), maxW - 14);
					lines.add(ls);
					int h = ls.size() * 11 + 8;
					boxes.add(new int[]{h});
					total += h + 4;
				}
				int yy = bottom - 6 - total + chatScroll;
				for (int i = 0; i < chat.size(); i++) {
					Msg m = chat.get(i);
					boolean mine = !m.from.equals(f.uuid);
					int w = 0;
					for (var l : lines.get(i)) w = Math.max(w, font.width(l));
					w += 14;
					int h = boxes.get(i)[0];
					int bx = mine ? cx + cw - 8 - w : cx + 8;
					Ui.round(g, bx, yy, w, h, 8, mine ? Ui.accent() : 0xFF24242C);
					int ty = yy + 5;
					for (var l : lines.get(i)) {
						g.drawString(font, l, bx + 7, ty, mine ? 0xFF0B0B10 : Ui.TEXT, false);
						ty += 11;
					}
					yy += h + 4;
				}
			}
			g.disableScissor();
			message.bounds(cx, py + ph - 32, cw - 28);
			message.render(g);
			boolean sh = Ui.inside(mx, my, cx + cw - 24, py + ph - 32, 24, 20);
			Ui.round(g, cx + cw - 24, py + ph - 32, 24, 20, 6, message.text.isBlank() ? 0xFF202027 : sh ? Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.15f) : Ui.accent());
			Ui.icon(g, "send", cx + cw - 18, py + ph - 27, 10, message.text.isBlank() ? Ui.MUTED : 0xFF0B0B10);
		}
		if (!status.isEmpty()) Ui.text(g, Ui.clip(status, pw - 200), px + pw - 40 - Ui.width(Ui.clip(status, pw - 200)), py + 13, statusColor);
	}

	private static String statusLine(Friend f) {
		if (!f.online) return "Offline";
		if ("playing".equals(f.state)) return f.game != null ? "Playing " + f.game : "Playing Minecraft";
		return "Online in Vanta";
	}

	// ---------------- input ----------------
	private void sendFriendRequest() {
		String n = add.text.trim();
		if (n.isEmpty()) return;
		setStatus("Sending…", Ui.TEXT_2);
		Social.add(n).thenAccept(e -> minecraft.execute(() -> {
			String st = e.getAsJsonObject().has("status") ? e.getAsJsonObject().get("status").getAsString() : "";
			setStatus("friends".equals(st) ? "You and " + n + " are now friends" : "Friend request sent to " + n, Ui.OK);
			add.text = "";
			poll();
		})).exceptionally(t -> { minecraft.execute(() -> setStatus(Social.error(t), Ui.BAD)); return null; });
	}

	private void sendMessage() {
		String t = message.text.trim();
		Friend f = friend();
		if (t.isEmpty() || f == null) return;
		message.text = "";
		Social.send(f.uuid, t).thenAccept(e -> minecraft.execute(this::refreshChat))
				.exceptionally(ex -> { minecraft.execute(() -> { message.text = t; setStatus(Social.error(ex), Ui.BAD); }); return null; });
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		if (Frame.closeHit(mx, my, px, py, pw)) { onClose(); return true; }
		if (!"online".equals(connection)) return super.mouseClicked(ev, dbl);
		add.click(mx, my);
		message.click(mx, my);
		int x = px + 12, ly = py + Frame.HEAD + 10 + 28;
		for (Req r : incoming) {
			if (Ui.inside(mx, my, x + listW - 52, ly + 4, 20, 18) || Ui.inside(mx, my, x + listW - 28, ly + 4, 20, 18)) {
				boolean accept = Ui.inside(mx, my, x + listW - 52, ly + 4, 20, 18);
				Social.respond(r.uuid, accept).thenAccept(e -> minecraft.execute(this::poll))
						.exceptionally(t -> { minecraft.execute(() -> setStatus(Social.error(t), Ui.BAD)); return null; });
				return true;
			}
			ly += 30;
		}
		for (Friend f : friends) {
			if (Ui.inside(mx, my, x, ly, listW - 4, 30)) { select(f.uuid); return true; }
			ly += 32;
		}
		int cx = x + listW + 14, cw = px + pw - 12 - cx;
		if (Ui.inside(mx, my, cx + cw - 24, py + ph - 32, 24, 20)) { sendMessage(); return true; }
		return super.mouseClicked(ev, dbl);
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		chatScroll = Math.max(0, chatScroll + (int) (sy * 16));
		return true;
	}

	@Override
	public boolean charTyped(CharacterEvent ev) {
		String c = ev.codepointAsString();
		if (add.type(c) || message.type(c)) return true;
		return super.charTyped(ev);
	}

	@Override
	public boolean keyPressed(KeyEvent ev) {
		int k = Keys.of(ev);
		if (k == 257 || k == 335) { // Enter
			if (add.focused) { sendFriendRequest(); return true; }
			if (message.focused) { sendMessage(); return true; }
		}
		if (add.key(k) || message.key(k)) return true;
		if (k == 344) { onClose(); return true; }
		return super.keyPressed(ev);
	}

	private void setStatus(String s, int c) {
		status = s;
		statusColor = c;
	}

	@Override
	public void onClose() {
		Social.close();
		minecraft.setScreen(parent);
	}

	@Override public boolean isPauseScreen() { return false; }
}
