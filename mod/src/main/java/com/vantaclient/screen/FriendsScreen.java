package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.vantaclient.online.Social;
import com.vantaclient.util.Heads;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

/** Friends in game: who's online and playing what, requests, adding by username, and chat. */
public final class FriendsScreen extends Screen {
	private record Friend(String uuid, String name, String skinUrl, boolean online, String state, String game, String server, int unread) {}
	private record Req(String uuid, String name, String skinUrl) {}
	private record Msg(String id, String from, String text, long at) {}

	private final Screen parent;
	private String connection = "loading", error;
	private List<Friend> friends = new ArrayList<>();
	private List<Req> incoming = new ArrayList<>(), outgoing = new ArrayList<>();
	private String removing; // the friend whose "Remove" was clicked once
	private String meName;
	private String selected;
	private List<Msg> chat;
	private String chatFor;
	private int chatScroll, listScroll, listH;
	private String chatError;
	private String status = "";
	private int statusColor = Ui.MUTED;
	private long lastPoll;
	private boolean polling;

	private final TextBox add = new TextBox("Username", 16, c -> Character.isLetterOrDigit(c) || c == '_');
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
			incoming = requests(o, "incoming");
			outgoing = requests(o, "outgoing");
			if (friend() == null) selected = null; // not friends any more
			if (selected == null && !friends.isEmpty()) select(friends.get(0).uuid);
			else if (selected != null) refreshChat();
		})).exceptionally(t -> {
			minecraft.execute(() -> { polling = false; connection = "error"; error = Social.error(t); });
			return null;
		});
	}

	private static List<Req> requests(JsonObject o, String key) {
		List<Req> l = new ArrayList<>();
		if (o.has(key) && o.get(key).isJsonArray()) for (JsonElement r : o.getAsJsonArray(key)) {
			JsonObject j = r.getAsJsonObject();
			l.add(new Req(s(j, "uuid"), s(j, "name"), s(j, "skinUrl")));
		}
		return l;
	}

	// ---------------- the list on the left ----------------
	/** One line of the list: a heading, a request, a friend, a request you sent, or a player on this server. */
	private record Row(int h, String head, Req in, Friend friend, Req sent, PlayerInfo here) {}

	private List<Row> rows() {
		List<Row> l = new ArrayList<>();
		if (!incoming.isEmpty()) l.add(head("Friend requests"));
		for (Req r : incoming) l.add(new Row(30, null, r, null, null, null));
		if (!friends.isEmpty() && l.size() > 0) l.add(head("Friends"));
		for (Friend f : friends) l.add(new Row(32, null, null, f, null, null));
		if (!outgoing.isEmpty()) l.add(head("Sent requests"));
		for (Req r : outgoing) l.add(new Row(28, null, null, null, r, null));
		List<PlayerInfo> here = here();
		if (!here.isEmpty()) l.add(head("On this server"));
		for (PlayerInfo p : here) l.add(new Row(28, null, null, null, null, p));
		return l;
	}
	private static Row head(String s) { return new Row(18, s, null, null, null, null); }

	/** For the developer test: players to show as if they were on this server. */
	public static List<PlayerInfo> playersForTest;
	private List<PlayerInfo> here = List.of();
	private long hereAt;

	/** Real players in the tab list who aren't friends yet; servers also put made-up lines in there. */
	private List<PlayerInfo> here() {
		if (System.currentTimeMillis() - hereAt < 500) return here;
		hereAt = System.currentTimeMillis();
		Set<String> known = new HashSet<>();
		for (Friend f : friends) known.add(id(f.uuid));
		for (Req r : incoming) known.add(id(r.uuid));
		for (Req r : outgoing) known.add(id(r.uuid));
		known.add(id(minecraft.getUser().getProfileId().toString()));
		List<PlayerInfo> l = new ArrayList<>();
		if (playersForTest != null) l.addAll(playersForTest);
		else if (minecraft.getConnection() != null) l.addAll(minecraft.getConnection().getListedOnlinePlayers());
		l.removeIf(p -> p.getProfile().id().version() != 4 || !p.getProfile().name().matches("\\w{2,16}") || known.contains(id(p.getProfile().id().toString())));
		l.sort((a, b) -> a.getProfile().name().compareToIgnoreCase(b.getProfile().name()));
		return here = l.size() > 100 ? l.subList(0, 100) : l;
	}
	/** For the developer test: clicks a button the way a mouse does. */
	public void clickForTest(String what, String name) {
		int x = px + 12, y = py + Frame.HEAD + 10, cx = x + listW + 14, cw = px + pw - 12 - cx;
		int[] at = switch (what) {
			case "retry" -> new int[]{px + 20, retryY + 5};
			case "box" -> new int[]{x + 10, y + 10};
			case "add" -> new int[]{x + listW - 4 - ADD_W / 2, y + 10};
			case "remove" -> new int[]{cx + cw - 10, y + 10};
			default -> null;
		};
		int ly = y + 28 + (friends.isEmpty() && incoming.isEmpty() ? 40 : 0);
		if (at == null) for (Row r : rows()) {
			String n = r.in != null ? r.in.name : r.friend != null ? r.friend.name : r.sent != null ? r.sent.name : r.here != null ? r.here.getProfile().name() : null;
			if (name.equals(n)) at = new int[]{what.equals("yes") ? x + listW - 42 : what.equals("open") ? x + 40 : x + listW - 18, ly + 12};
			ly += r.h;
		}
		if (name != null && at != null) { // scroll there first, like a person would
			int seen = py + ph - 12 - (y + 28);
			listScroll = Math.max(0, Math.min(ly - (y + 28) - seen, at[1] - (y + 28) - seen / 2));
			at[1] -= listScroll;
		}
		if (at == null) throw new IllegalStateException("no " + what + " for " + name);
		mouseClicked(new MouseButtonEvent(at[0], at[1], new net.minecraft.client.input.MouseButtonInfo(com.mojang.blaze3d.platform.InputConstants.MOUSE_BUTTON_LEFT, 0)), false);
	}
	public void typeForTest(String s) { add.text = s; }
	public String typedForTest(boolean focus) { add.focused |= focus; return add.text; }
	/** Everything the list shows, for the developer test. */
	public String listForTest() {
		StringBuilder b = new StringBuilder(String.valueOf(connection));
		for (Row r : rows()) b.append(" | ").append(r.head != null ? r.head + ":" : r.in != null ? r.in.name : r.friend != null ? r.friend.name : r.sent != null ? r.sent.name : r.here.getProfile().name());
		return b + " | " + status;
	}

	private static String id(String uuid) { return uuid == null ? "" : uuid.replace("-", ""); }

	private void select(String uuid) {
		selected = uuid;
		removing = null;
		chat = null;
		chatError = null;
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
			chatError = null;
		})).exceptionally(t -> {
			minecraft.execute(() -> { if (want.equals(selected)) chatError = Social.error(t); });
			return null;
		});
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
		com.vantaclient.compat.TextInput.want(minecraft, this, add.focused || message.focused);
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
			if (canRetry()) {
				retryY = y + 34;
				Ui.iconButton(g, x + 4, retryY, 84, 20, "refresh-cw", "Try again", true, Ui.inside(mx, my, x + 4, retryY, 84, 20));
				Ui.text(g, "You can add friends here as soon as Vanta is connected.", x + 4, retryY + 30, Ui.MUTED);
			}
			return;
		}

		// left: add + list
		add.bounds(x, y, listW - 4 - ADD_W - 4);
		add.render(g);
		boolean can = !add.text.isBlank();
		boolean addH = Ui.inside(mx, my, x + listW - 4 - ADD_W, y, ADD_W, 20);
		Ui.iconButton(g, x + listW - 4 - ADD_W, y, ADD_W, 20, "user-plus", "Add", can, addH);
		int ly = y + 28;
		int listBottom = py + ph - 12;
		List<Row> rows = rows();
		boolean nobody = friends.isEmpty() && incoming.isEmpty();
		listH = nobody ? 40 : 0;
		for (Row r : rows) listH += r.h;
		listScroll = Math.max(0, Math.min(listScroll, listH - (listBottom - ly)));
		boolean inList = my >= ly && my < listBottom;
		int hy = inList ? my : -1000; // nothing outside the visible part lights up
		g.enableScissor(x, ly, x + listW, listBottom);
		ly -= listScroll;
		if (nobody) {
			Ui.wrap(g, "No friends yet. Type a Minecraft username above and click Add.", x + 2, ly + 2, listW - 8, Ui.MUTED);
			ly += 40;
		}
		for (Row row : rows) {
			if (ly + row.h < y + 28 || ly > listBottom) { ly += row.h; continue; }
			if (row.head != null) Ui.text(g, row.head, x + 2, ly + 6, Ui.MUTED);
			if (row.sent != null) {
				Heads.draw(g, row.sent.skinUrl, x + 6, ly + 5, 16);
				Ui.text(g, Ui.clip(row.sent.name, listW - 62), x + 28, ly + 9, Ui.TEXT_2);
				small(g, "x", x + listW - 28, ly + 4, false, Ui.inside(mx, hy, x + listW - 28, ly + 4, 20, 18));
			}
			if (row.here != null) {
				PlayerFaceRenderer.draw(g, row.here.getSkin(), x + 6, ly + 5, 16);
				Ui.text(g, Ui.clip(row.here.getProfile().name(), listW - 62), x + 28, ly + 9, Ui.TEXT_2);
				small(g, "plus", x + listW - 28, ly + 4, true, Ui.inside(mx, hy, x + listW - 28, ly + 4, 20, 18));
			}
			Req r = row.in;
			if (r != null) {
			Ui.round(g, x, ly, listW - 4, 26, 6, 0xFF17171D);
			Heads.draw(g, r.skinUrl, x + 6, ly + 5, 16);
			Ui.text(g, Ui.clip(r.name, listW - 80), x + 28, ly + 9, Ui.TEXT);
			small(g, "check", x + listW - 52, ly + 4, true, Ui.inside(mx, hy, x + listW - 52, ly + 4, 20, 18));
			small(g, "x", x + listW - 28, ly + 4, false, Ui.inside(mx, hy, x + listW - 28, ly + 4, 20, 18));
			}
			Friend f = row.friend;
			if (f != null) {
			boolean sel = f.uuid.equals(selected);
			boolean hv = Ui.inside(mx, hy, x, ly, listW - 4, 30);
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
			}
			ly += row.h;
		}
		g.disableScissor();
		int seen = listBottom - (y + 28);
		if (listH > seen) { // more below or above
			int bar = Math.max(12, seen * seen / listH);
			Ui.round(g, x + listW, y + 28 + (seen - bar) * listScroll / (listH - seen), 2, bar, 1, 0xFF4A4A55);
		}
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
			String rm = f.uuid.equals(removing) ? "Click again to remove" : "Remove";
			int rw = Ui.width(rm) + 12;
			boolean rmH = Ui.inside(mx, my, cx + cw - rw, y + 2, rw, 18);
			if (rmH || f.uuid.equals(removing)) Ui.round(g, cx + cw - rw, y + 2, rw, 18, 5, 0x18FFFFFF);
			Ui.text(g, rm, cx + cw - rw + 6, y + 7, f.uuid.equals(removing) ? Ui.BAD : rmH ? Ui.TEXT : Ui.MUTED);
			String sl = statusLine(f) + (f.server != null ? " · " + f.server : "");
			Ui.text(g, Ui.clip(sl, cw - rw - 6), cx, y + 14, Ui.MUTED);
			int top = y + 30, bottom = py + ph - 40;
			Ui.round(g, cx, top - 2, cw, bottom - top + 4, 8, 0xFF111115);
			g.enableScissor(cx, top, cx + cw, bottom);
			if (chat == null || !selected.equals(chatFor)) {
				if (chatError == null) Ui.text(g, "Loading…", cx + 8, top + 6, Ui.MUTED);
				else Ui.wrap(g, chatError, cx + 8, top + 6, cw - 16, Ui.BAD);
			}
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
				chatScroll = Math.min(chatScroll, Math.max(0, total + 10 - (bottom - top))); // no further than the first message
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

	private static final int ADD_W = 46;
	private int retryY;
	private boolean canRetry() { return connection == null || "error".equals(connection) || "off".equals(connection); }

	/** A small square button in the list. */
	private static void small(GuiGraphics g, String icon, int x, int y, boolean primary, boolean hover) {
		Ui.round(g, x, y, 20, 18, 5, primary ? hover ? Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.15f) : Ui.accent() : hover ? 0xFF2C2C35 : 0xFF202027);
		Ui.icon(g, icon, x + 5, y + 4, 10, primary ? 0xFF0B0B10 : Ui.TEXT_2);
	}

	private static String statusLine(Friend f) {
		if (!f.online) return "Offline";
		if ("playing".equals(f.state)) return f.game != null ? "Playing " + f.game : "Playing Minecraft";
		return "Online in Vanta";
	}

	// ---------------- input ----------------
	private void sendFriendRequest() {
		String n = add.text.trim();
		if (n.isEmpty()) { add.focused = true; message.focused = false; return; }
		request(n);
	}

	private void request(String n) {
		setStatus("Sending…", Ui.TEXT_2);
		Social.add(n).thenAccept(e -> minecraft.execute(() -> {
			String st = e.getAsJsonObject().has("status") ? e.getAsJsonObject().get("status").getAsString() : "";
			setStatus("friends".equals(st) ? "You and " + n + " are now friends" : "Friend request sent to " + n, Ui.OK);
			if (add.text.trim().equalsIgnoreCase(n)) add.text = "";
			again();
		})).exceptionally(t -> { minecraft.execute(() -> setStatus(Social.error(t), Ui.BAD)); return null; });
	}

	/** Shows the change straight away, also when an older answer is still on its way. */
	private void again() {
		polling = false;
		hereAt = 0;
		poll();
	}

	/** Runs a change of the friends list and shows how it went. */
	private void change(CompletableFuture<JsonElement> call, String done) {
		call.thenAccept(e -> minecraft.execute(() -> { setStatus(done, Ui.TEXT_2); again(); }))
				.exceptionally(t -> { minecraft.execute(() -> setStatus(Social.error(t), Ui.BAD)); return null; });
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
		if (!"online".equals(connection)) {
			if (canRetry() && Ui.inside(mx, my, px + 16, retryY, 84, 20)) {
				connection = "connecting";
				Social.reconnect().whenComplete((r, t) -> minecraft.execute(this::again));
				return true;
			}
			return super.mouseClicked(ev, dbl);
		}
		add.click(mx, my);
		message.click(mx, my);
		int x = px + 12, ly = py + Frame.HEAD + 10 + 28;
		if (Ui.inside(mx, my, x + listW - 4 - ADD_W, ly - 28, ADD_W, 20)) { sendFriendRequest(); return true; }
		boolean inList = my >= ly && my < py + ph - 12;
		ly -= listScroll;
		if (friends.isEmpty() && incoming.isEmpty()) ly += 40; // the hint
		if (inList) for (Row r : rows()) {
			boolean first = Ui.inside(mx, my, x + listW - 52, ly + 4, 20, 18), second = Ui.inside(mx, my, x + listW - 28, ly + 4, 20, 18);
			if (r.in != null && (first || second)) { change(Social.respond(r.in.uuid, first), first ? "You and " + r.in.name + " are now friends" : "Request declined"); return true; }
			if (r.sent != null && second) { change(Social.respond(r.sent.uuid, false), "Request to " + r.sent.name + " cancelled"); return true; }
			if (r.here != null && second) { request(r.here.getProfile().name()); return true; }
			if (r.friend != null && Ui.inside(mx, my, x, ly, listW - 4, 30)) { select(r.friend.uuid); return true; }
			ly += r.h;
		}
		int cx = x + listW + 14, cw = px + pw - 12 - cx;
		Friend f = friend();
		if (f != null) {
			boolean sure = f.uuid.equals(removing);
			int rw = Ui.width(sure ? "Click again to remove" : "Remove") + 12;
			boolean hit = Ui.inside(mx, my, cx + cw - rw, py + Frame.HEAD + 12, rw, 18);
			removing = hit && !sure ? f.uuid : null;
			if (hit) { if (sure) change(Social.remove(f.uuid), f.name + " removed"); return true; }
		}
		if (Ui.inside(mx, my, cx + cw - 24, py + ph - 32, 24, 20)) { sendMessage(); return true; }
		return super.mouseClicked(ev, dbl);
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent ev, double dx, double dy) {
		return add.drag(ev.x()) || message.drag(ev.x()) || super.mouseDragged(ev, dx, dy);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent ev) {
		add.release();
		message.release();
		return super.mouseReleased(ev);
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		if (mx < px + 12 + listW) listScroll = Math.max(0, listScroll - (int) (sy * 16));
		else chatScroll = Math.max(0, chatScroll + (int) (sy * 16));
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
		if (add.key(ev) || message.key(ev)) return true;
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
