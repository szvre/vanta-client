package com.vantaclient.screen;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.vantaclient.online.Accounts;
import com.vantaclient.online.Bridge;
import com.vantaclient.util.Heads;
import com.vantaclient.util.Keys;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.world.entity.player.PlayerSkin;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * The account menu, the same as the launcher's: it opens out of the account button, over the menu it
 * is on. Pick an account to play as it, sign one out, or add one (Microsoft's page opens from the
 * launcher). Drawn on the main menu's canvas (see MainMenu), so it has the same size everywhere.
 */
public final class AccountScreen extends Screen {
	private record Acc(String id, String name, String skinUrl, boolean needsReauth) {}

	private static final int W = 440, HEAD = 80, ROW = 56, ADD = 52, PAD = 8, MAX_ROWS = 6;

	private final Screen parent;
	private final AbstractWidget from;
	private final Supplier<PlayerSkin> skin = TitleLayout.ownSkin();
	private final long openedAt = System.currentTimeMillis();
	private List<Acc> accounts;
	private String note = "";
	private int noteColor = 0xFFA0A4B8;
	private String busy, removing;
	private boolean adding;
	private int ticks, scroll;

	public AccountScreen(Screen parent) { this(parent, null); }

	/** @param from the button it opens out of */
	public AccountScreen(Screen parent, AbstractWidget from) {
		super(Component.literal("Accounts"));
		this.parent = parent;
		this.from = from;
	}

	@Override
	protected void init() {
		if (parent != null && parent.width == 0) parent.init(width, height);
		if (accounts == null) load();
	}

	/** The button it hangs on has moved, so it closes. */
	@Override
	public void resize(int w, int h) { onClose(); }

	// ---------------- the launcher's accounts ----------------
	private void load() {
		if (!Bridge.available()) return;
		Bridge.get("/accounts").thenAccept(e -> minecraft.execute(() -> read(e.getAsJsonObject()))).exceptionally(t -> {
			minecraft.execute(() -> { adding = false; say(Bridge.error(t), true); });
			return null;
		});
	}

	/** Developer self-test: accounts as the launcher would send them. */
	public void showForTest(JsonObject o, String removing) { read(o); this.removing = removing; }

	private static String text(JsonObject o, String k) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : null; }

	private void read(JsonObject o) {
		List<Acc> l = new ArrayList<>();
		for (JsonElement a : o.getAsJsonArray("accounts")) {
			JsonObject j = a.getAsJsonObject();
			l.add(new Acc(text(j, "id"), text(j, "name"), text(j, "skinUrl"), j.has("needsReauth") && j.get("needsReauth").getAsBoolean()));
		}
		accounts = l;
		if (!adding || !o.has("signIn")) return;
		JsonObject s = o.getAsJsonObject("signIn");
		if (s.get("open").getAsBoolean()) return;
		adding = false;
		say("", false);
		String error = text(s, "error"), id = text(s, "id");
		if (error != null) say(error, true);
		else for (Acc a : l) if (a.id.equals(id) && !isCurrent(a) && minecraft.level == null) pick(a);
	}

	private boolean isCurrent(Acc a) {
		return a.id.replace("-", "").equalsIgnoreCase(minecraft.getUser().getProfileId().toString().replace("-", ""));
	}

	private void pick(Acc a) {
		busy = a.id;
		say("", false);
		Accounts.switchTo(a.id).thenAccept(name -> minecraft.execute(() -> {
			busy = null;
			if (minecraft.screen == this) onClose(); // the menu underneath comes back with the new name and skin
		})).exceptionally(t -> {
			minecraft.execute(() -> { busy = null; say(Bridge.error(t), true); });
			return null;
		});
	}

	private void add() {
		adding = true;
		ticks = 0;
		say("Finish signing in on the Microsoft page.", false);
		Bridge.post("/accounts/add", Map.of()).exceptionally(t -> {
			minecraft.execute(() -> { adding = false; say(Bridge.error(t), true); });
			return null;
		});
	}

	private void remove(Acc a) {
		removing = null;
		Bridge.post("/accounts/remove", Map.of("id", a.id)).thenAccept(e -> minecraft.execute(this::load)).exceptionally(t -> {
			minecraft.execute(() -> say(Bridge.error(t), true));
			return null;
		});
	}

	private void say(String s, boolean bad) {
		note = s;
		noteColor = bad ? 0xFFF08A8A : 0xFFA0A4B8;
	}

	@Override
	public void tick() {
		if (adding && ++ticks % 20 == 0) load();
	}

	// ---------------- layout (canvas pixels) ----------------
	private float unit() { return MainMenu.unit(width, height); }
	private int rows() { return accounts == null ? 0 : Math.min(MAX_ROWS, accounts.size()); }

	private String noteText() {
		if (!note.isEmpty()) return note;
		if (!Bridge.available()) return "Start Minecraft from the Vanta launcher to switch accounts here.";
		if (accounts == null) return "Loading…";
		if (minecraft.level != null) return "Leave the world to switch accounts.";
		return "";
	}

	private List<String> noteLines() {
		List<String> out = new ArrayList<>();
		String line = "";
		for (String w : noteText().split(" ")) {
			String next = line.isEmpty() ? w : line + " " + w;
			if (!line.isEmpty() && MainMenu.width(next, 15, false) > W - 40) { out.add(line); line = w; } else line = next;
		}
		if (!line.isEmpty()) out.add(line);
		return out;
	}

	private int panelH() {
		int notes = noteLines().size();
		return HEAD + PAD + rows() * ROW + (Bridge.available() ? ADD : 0) + (notes > 0 ? notes * 22 + 10 : 0) + PAD;
	}

	private int[] place() {
		float u = unit(), cw = width / u, ch = height / u;
		int h = panelH();
		float x = (cw - W) / 2, y = 90;
		if (from != null) {
			float ax = from.getX() / u, ay = from.getY() / u, aw = from.getWidth() / u, ah = from.getHeight() / u, mid = ax + aw / 2;
			// flush with the button: its right edge on the right half, its left edge on the left
			x = Math.abs(mid - cw / 2) < cw * 0.2f ? mid - W / 2f : mid > cw / 2 ? ax + aw - W : ax;
			boolean up = ay + ah / 2 > ch * 0.6f;
			// a small button in the middle keeps its row free; otherwise the menu covers the button it came out of
			y = !up ? ay : Math.abs(mid - cw / 2) < cw * 0.2f ? ay - h - 14 : ay + ah - h;
		}
		return new int[]{Math.round(Math.max(12, Math.min(x, cw - W - 12))), Math.round(Math.max(12, Math.min(y, ch - h - 12)))};
	}

	private static boolean in(double mx, double my, int x, int y, int w, int h) { return mx >= x && my >= y && mx < x + w && my < y + h; }

	// ---------------- drawing ----------------
	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (parent == null) { super.renderBackground(g, mx, my, d); return; }
		parent.renderBackground(g, -1, -1, d);
		g.nextStratum();
		parent.render(g, -1, -1, d);
		g.nextStratum();
	}

	@Override
	public void render(GuiGraphics g, int mouseX, int mouseY, float delta) {
		float u = unit();
		double mx = mouseX / u, my = mouseY / u;
		int[] p = place();
		int x = p[0], y = p[1], h = panelH();
		float in = Math.min(1f, (System.currentTimeMillis() - openedAt) / 120f);
		g.pose().pushMatrix();
		g.pose().scale(u, u);
		g.pose().translate(0, -6 * (1 - in) * (1 - in));

		MainMenu.spot(g, x - 60, y - 40, W + 120, h + 110, 0x90000000);
		MainMenu.round(g, x, y, W, h, 16, 0xFF111116);
		MainMenu.ring(g, x, y, W, h, 16, 0xFF26262E);

		// you
		PlayerFaceRenderer.draw(g, skin.get(), x + 18, y + 17, 46);
		MainMenu.name(g, MainMenu.fitName(minecraft.getUser().getName(), 19, W - 130), x + 80, y + 30, 19, 0xFFECECF1);
		MainMenu.text(g, "Minecraft account", x + 80, y + 53, 15, 0xFF6E6E7A, false);
		MainMenu.icon(g, "chevron-up", x + W - 30, y + 40, 20, in(mx, my, x, y, W, HEAD) ? 0xFFECECF1 : 0xFF8D91A6);
		g.fill(x + 1, y + HEAD - 1, x + W - 1, y + HEAD, 0xFF26262E);

		int top = y + HEAD + PAD, ry = top;
		if (accounts != null) {
			scroll = Math.max(0, Math.min(scroll, accounts.size() - rows()));
			for (int i = scroll; i < scroll + rows(); i++, ry += ROW) row(g, accounts.get(i), x, ry, mx, my);
			if (accounts.size() > rows()) {
				int track = rows() * ROW - 8, bar = track * rows() / accounts.size();
				g.fill(x + W - 6, top + (track - bar) * scroll / (accounts.size() - rows()), x + W - 3, top + (track - bar) * scroll / (accounts.size() - rows()) + bar, 0x40FFFFFF);
			}
		}
		if (Bridge.available()) {
			boolean hv = !adding && in(mx, my, x + PAD, ry, W - 2 * PAD, ADD - 6);
			if (hv) MainMenu.round(g, x + PAD, ry, W - 2 * PAD, ADD - 6, 12, 0x12FFFFFF);
			MainMenu.icon(g, "plus", x + 36, ry + 23, 20, hv ? 0xFFFFFFFF : 0xFFB4B4C0);
			MainMenu.text(g, adding ? "Signing in…" : "Add account", x + 58, ry + 23, 18, hv ? 0xFFFFFFFF : 0xFFB4B4C0, true);
			ry += ADD;
		}
		for (String l : noteLines()) {
			MainMenu.text(g, l, x + 20, ry + 14, 15, noteColor, false);
			ry += 22;
		}
		g.pose().popMatrix();
	}

	private boolean canPick(Acc a) { return busy == null && minecraft.level == null && !isCurrent(a); }

	private void row(GuiGraphics g, Acc a, int x, int y, double mx, double my) {
		int h = ROW - 4, mid = y + h / 2;
		boolean hv = in(mx, my, x + PAD, y, W - 2 * PAD, h);
		if (a.id.equals(removing)) {
			MainMenu.round(g, x + PAD, y, W - 2 * PAD, h, 12, 0x24F87171);
			float end = MainMenu.width("?", 17, true) + 3, ask = MainMenu.width("Sign out ", 17, true);
			if (ask + MainMenu.nameWidth(a.name, 17) + end > W - 206) ask = 0; // the button says it too; the whole name matters more
			String who = MainMenu.fitName(a.name, 17, W - 206 - ask - end);
			if (ask > 0) MainMenu.text(g, "Sign out ", x + 24, mid, 17, 0xFFECECF1, true);
			MainMenu.name(g, who, x + 24 + ask, mid, 17, 0xFFECECF1);
			MainMenu.text(g, "?", x + 27 + ask + MainMenu.nameWidth(who, 17), mid, 17, 0xFFECECF1, true);
			boolean yes = in(mx, my, x + W - 172, y + 8, 84, h - 16), no = in(mx, my, x + W - 82, y + 8, 64, h - 16);
			MainMenu.round(g, x + W - 172, y + 8, 84, h - 16, 12, yes ? 0xFFF87171 : 0xFFDC5555);
			MainMenu.centre(g, "Sign out", x + W - 130, mid, 15, 0xFFFFFFFF, true);
			MainMenu.round(g, x + W - 82, y + 8, 64, h - 16, 12, no ? 0x30FFFFFF : 0x1CFFFFFF);
			MainMenu.centre(g, "Keep", x + W - 50, mid, 15, 0xFFECECF1, true);
			return;
		}
		boolean cur = isCurrent(a), out = in(mx, my, x + W - 56, y + 6, 40, h - 12);
		if (hv && !out && (canPick(a) || cur)) MainMenu.round(g, x + PAD, y, W - 2 * PAD, h, 12, 0x12FFFFFF);
		MainMenu.icon(g, cur ? "radio-on" : "radio", x + 32, mid, 22, cur ? Ui.accent() : 0xFF6E6E7A);
		Heads.draw(g, a.skinUrl, x + 56, mid - 17, 34);
		String state = a.id.equals(busy) ? "Switching…" : a.needsReauth ? "expired" : null;
		float room = W - 170 - (state == null ? 0 : MainMenu.width(state, 14, false) + 8);
		String n = MainMenu.fitName(a.name, 18, room);
		MainMenu.name(g, n, x + 102, mid, 18, cur || minecraft.level == null ? 0xFFECECF1 : 0xFF9A9AA6);
		if (state != null) MainMenu.text(g, state, x + 112 + MainMenu.nameWidth(n, 18), mid, 14, a.needsReauth ? 0xFFF5B84B : 0xFFA0A4B8, false);
		if (out) MainMenu.round(g, x + W - 56, y + 6, 40, h - 12, 12, 0x18FFFFFF);
		MainMenu.icon(g, "log-out", x + W - 36, mid, 20, out ? 0xFFECECF1 : 0xFF8D91A6);
	}

	// ---------------- input ----------------
	private void click() { minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F)); }

	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		float u = unit();
		double mx = ev.x() / u, my = ev.y() / u;
		int[] p = place();
		int x = p[0], y = p[1];
		// a click beside it, or on its head, closes it
		if (!in(mx, my, x, y, W, panelH()) || my < y + HEAD) { click(); onClose(); return true; }
		int ry = y + HEAD + PAD;
		if (accounts != null) for (int i = scroll; i < scroll + rows(); i++, ry += ROW) {
			if (!in(mx, my, x + PAD, ry, W - 2 * PAD, ROW - 4)) continue;
			Acc a = accounts.get(i);
			if (a.id.equals(removing)) {
				if (mx >= x + W - 172 && mx < x + W - 88) { click(); remove(a); }
				else if (mx >= x + W - 82) { click(); removing = null; }
				return true;
			}
			if (mx >= x + W - 56) { if (busy == null && !adding) { click(); removing = a.id; } return true; }
			removing = null;
			if (canPick(a) && !adding) {
				click();
				if (a.needsReauth) add(); else pick(a);
			} else if (isCurrent(a)) { click(); onClose(); }
			return true;
		}
		if (Bridge.available() && !adding && busy == null && in(mx, my, x + PAD, ry, W - 2 * PAD, ADD - 6)) { click(); add(); }
		return true;
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		scroll -= (int) Math.signum(sy);
		return true;
	}

	@Override
	public boolean keyPressed(net.minecraft.client.input.KeyEvent ev) {
		if (Keys.of(ev) == 344) { onClose(); return true; }
		return super.keyPressed(ev);
	}

	@Override public void onClose() { minecraft.setScreen(parent); }

	@Override public boolean isPauseScreen() { return parent != null && parent.isPauseScreen(); }
}
