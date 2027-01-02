package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.Setting;
import com.vantaclient.hud.VanillaElement;
import com.vantaclient.util.Ui;
import net.minecraft.client.OptionInstance;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The Vanta menu (Right Shift, or the V button). In a world: HUD modules (with search and the
 * layout editor) and the vanilla HUD. Everywhere: performance and appearance.
 */
public final class VantaMenuScreen extends Screen {
	public enum Page {
		HUD("HUD modules", "layout-dashboard", true),
		CROSSHAIR("Crosshair", "crosshair", true),
		VANILLA("Vanilla HUD", "monitor", true),
		PERFORMANCE("Performance", "gauge", false),
		APPEARANCE("Appearance", "palette", false);
		final String label, icon;
		final boolean needsWorld;
		Page(String l, String i, boolean w) { label = l; icon = i; needsWorld = w; }
	}

	private final Screen parent;
	private Page section;
	private HudModule open;
	private final SettingsPanel panel = new SettingsPanel();
	private final CrosshairPage crosshair = new CrosshairPage();
	private int scroll;
	private final TextBox search = new TextBox("Search modules…", 32, c -> true);
	private final long openedAt = System.currentTimeMillis();

	private int px, py, pw, ph;
	/** The sidebar gets narrower in a small window (or at a big GUI scale), so the pages keep room for their text. */
	private int side() { return pw < 380 ? 38 : pw < 480 ? 108 : 128; }

	public VantaMenuScreen() { this(null, null); }

	public VantaMenuScreen(Screen parent) { this(parent, null); }

	public VantaMenuScreen(Screen parent, Page start) {
		super(Component.literal("Vanta"));
		this.parent = parent;
		this.section = start;
	}

	private boolean inWorld() { return minecraft != null && minecraft.player != null; }

	private List<Page> pages() {
		List<Page> l = new ArrayList<>();
		for (Page p : Page.values()) if (!p.needsWorld || inWorld()) l.add(p);
		return l;
	}

	@Override
	protected void init() {
		pw = Math.min(640, width - 24);
		ph = Math.min(360, height - 24);
		px = (width - pw) / 2;
		py = (height - ph) / 2;
		if (section == null || !pages().contains(section)) section = pages().get(0);
	}

	@Override public boolean isPauseScreen() { return false; }

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (minecraft.level == null) super.renderBackground(g, mx, my, d);
		else if (VantaConfig.get().menuBlur) renderBlurredBackground(g);
		g.fill(0, 0, width, height, 0x88050507);
	}

	// ---------------- layout helpers ----------------
	/** Where the switch of the first module is (for the developer test). */
	public int[] firstSwitch() {
		int cw = contentW(), cols = cw > 400 ? 3 : 2, cardW = (cw - 6 * (cols - 1)) / cols;
		return new int[]{contentX() + cardW - 20, contentY() + 28 + 13};
	}
	/** The middle of the Realms button, or null in a world (for the developer test). */
	public int[] realmsAt() { return inWorld() ? null : new int[]{px + 20, py + Frame.HEAD + 10 + (pages().size() + 1) * 25 + 11}; }
	/** The middle of the Friends button (for the developer test). */
	public int[] friendsAt() { return new int[]{px + 20, py + Frame.HEAD + 10 + pages().size() * 25 + 11}; }
	/** Where to click on the crosshair page (for the developer test). */
	public int[] crosshairAt(String what, int a, int b) { return crosshair.at(what, a, b); }
	private int contentX() { return px + side() + 14; }
	private int contentY() { return py + Frame.HEAD + 12; }
	private int contentW() { return pw - side() - 28; }
	private int contentH() { return ph - Frame.HEAD - 22; }

	private boolean showEdit() { return section == Page.HUD && open == null && inWorld(); }

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		com.vantaclient.compat.TextInput.want(minecraft, this, panel.isTyping() || section == Page.HUD && open == null);
		float e = Math.min(1f, (System.currentTimeMillis() - openedAt) / 140f);
		g.pose().pushMatrix();
		g.pose().translate(0, (1 - e) * (1 - e) * 8);

		Frame.draw(g, px, py, pw, ph, "vanta", "Vanta", "Right Shift", mx, my);
		if (showEdit()) Frame.headerButton(g, px + pw - 34, py, "move", "Edit layout", true, mx, my);

		// sidebar
		int sy = py + Frame.HEAD + 10;
		for (Page s : pages()) {
			sideItem(g, s.icon, s.label, sy, s == section, mx, my);
			sy += 25;
		}
		sideItem(g, "users", "Friends", sy, false, mx, my);
		if (!inWorld()) sideItem(g, "server", "Realms", sy + 25, false, mx, my);
		Ui.rect(g, px + side(), py + Frame.HEAD + 1, 1, ph - Frame.HEAD - 2, 0xFF1F1F26);

		int cx = contentX(), cy = contentY(), cw = contentW(), ch = contentH();
		if (open != null) renderModuleSettings(g, mx, my, cx, cy, cw, ch);
		else switch (section) {
			case HUD -> renderModules(g, mx, my, cx, cy, cw, ch);
			case CROSSHAIR -> crosshair.render(g, mx, my, cx, cy, cw, ch);
			default -> renderSettingsSection(g, mx, my, cx, cy, cw, ch);
		}
		if (side() < 60) { // icons only: the name shows beside the one you point at
			List<String> names = new ArrayList<>();
			for (Page s : pages()) names.add(s.label);
			names.add("Friends");
			if (!inWorld()) names.add("Realms");
			for (int i = 0; i < names.size(); i++) if (Ui.inside(mx, my, px + 8, py + Frame.HEAD + 10 + i * 25, side() - 16, 22)) {
				int ty = py + Frame.HEAD + 10 + i * 25, tw = Ui.width(names.get(i)) + 14;
				Ui.round(g, px + side() + 2, ty + 2, tw, 18, 5, 0xFF24242C);
				Ui.text(g, names.get(i), px + side() + 9, ty + 7, Ui.TEXT);
			}
		}
		g.pose().popMatrix();
	}

	private void sideItem(GuiGraphics g, String icon, String label, int y, boolean on, int mx, int my) {
		int w = side() - 16;
		if (on) Ui.round(g, px + 8, y, w, 22, 6, Ui.alpha(Ui.accent(), 0x2A));
		else if (Ui.inside(mx, my, px + 8, y, w, 22)) Ui.round(g, px + 8, y, w, 22, 6, 0x12FFFFFF);
		Ui.icon(g, icon, px + (side() < 60 ? 14 : 16), y + 6, 10, on ? Ui.accent() : Ui.MUTED);
		if (side() >= 60) Ui.text(g, label, px + 32, y + 7, on ? Ui.TEXT : Ui.TEXT_2);
	}

	// ---------------- HUD module cards ----------------
	private static final int CARD_H = 40;

	private List<HudModule> shownModules() {
		String q = search.text.trim().toLowerCase(Locale.ROOT);
		List<HudModule> out = new ArrayList<>();
		for (HudModule m : Hud.MODULES) {
			if (q.isEmpty() || m.name.toLowerCase(Locale.ROOT).contains(q) || m.description.toLowerCase(Locale.ROOT).contains(q)
					|| m.category.name().toLowerCase(Locale.ROOT).contains(q)) out.add(m);
		}
		// enabled first, then alphabetical
		out.sort((a, b) -> a.name.compareToIgnoreCase(b.name)); // fixed order: switching one on must not move it
		return out;
	}

	private void renderModules(GuiGraphics g, int mx, int my, int x, int y, int w, int h) {
		// search
		int sw = w - 74;
		search.bounds(x, y, sw);
		search.render(g);
		int on = 0;
		for (HudModule m : Hud.MODULES) if (m.enabled) on++;
		boolean rh = Ui.inside(mx, my, x + w - 68, y, 68, 20);
		Ui.iconButton(g, x + w - 68, y, 68, 20, "rotate-ccw", "Reset", false, rh);

		int top = y + 28;
		int cols = w > 400 ? 3 : 2, gap = 6;
		int cw = (w - gap * (cols - 1)) / cols;
		List<HudModule> list = shownModules();
		int rows = (list.size() + cols - 1) / cols;
		int maxScroll = Math.max(0, rows * (CARD_H + gap) - (h - 28));
		scroll = Math.max(0, Math.min(scroll, maxScroll));
		g.enableScissor(x, top, x + w, y + h);
		for (int i = 0; i < list.size(); i++) {
			HudModule m = list.get(i);
			int cx = x + (i % cols) * (cw + gap);
			int cy = top + (i / cols) * (CARD_H + gap) - scroll;
			boolean hv = Ui.inside(mx, my, cx, cy, cw, CARD_H) && my >= top && my < y + h;
			Ui.round(g, cx, cy, cw, CARD_H, 8, hv ? 0xFF1A1A20 : 0xFF141418);
			Ui.outline(g, cx, cy, cw, CARD_H, 8, m.enabled ? Ui.alpha(Ui.accent(), 0x90) : 0xFF23232B);
			Ui.text(g, Ui.clip(m.name, cw - 44), cx + 10, cy + 9, m.enabled ? Ui.TEXT : Ui.TEXT_2);
			Ui.text(g, Ui.clip(m.description, cw - 20), cx + 10, cy + 23, Ui.MUTED);
			Ui.toggle(g, cx + cw - 32, cy + 8, m.enabled, hv ? 1 : 0);
		}
		if (list.isEmpty()) Ui.text(g, "No module matches \"" + search.text + "\"", x, top + 6, Ui.MUTED);
		g.disableScissor();
		String count = on + " on";
		Ui.text(g, count, x + sw - Ui.width(count) - 8, y + 6, Ui.MUTED);
	}

	// ---------------- module settings ----------------
	private void renderModuleSettings(GuiGraphics g, int mx, int my, int x, int y, int w, int h) {
		boolean bh = Ui.inside(mx, my, x, y, 90, 16);
		Ui.icon(g, "chevron-left", x, y + 3, 10, bh ? Ui.TEXT : Ui.MUTED);
		Ui.text(g, "HUD modules", x + 13, y + 4, bh ? Ui.TEXT : Ui.MUTED);
		Ui.textBold(g, open.name, x, y + 22, Ui.TEXT);
		Ui.toggle(g, x + w - 24, y + 21, open.enabled, 0);
		Ui.text(g, Ui.clip(open.description, w - 40), x, y + 35, Ui.MUTED);
		panel.set(open.settings(), () -> {});
		panel.bounds(x - 4, y + 50, w + 8, h - 50);
		panel.render(g, mx, my);
	}

	// ---------------- vanilla / performance / appearance ----------------
	private List<Setting<?>> vanillaSettings, perfSettings, lookSettings;

	private List<Setting<?>> sectionSettings() {
		return switch (section) {
			case VANILLA -> vanillaSettings != null ? vanillaSettings : (vanillaSettings = buildVanilla());
			case PERFORMANCE -> perfSettings != null ? perfSettings : (perfSettings = buildPerformance());
			default -> lookSettings != null ? lookSettings : (lookSettings = buildLook());
		};
	}

	private List<Setting<?>> buildVanilla() {
		List<Setting<?>> l = new ArrayList<>();
		for (VanillaElement e : VanillaElement.values()) {
			l.add(new Setting.Bool(e.name() + "v", e.label, () -> e.visible, v -> e.visible = v));
			l.add(new Setting.Num(e.name() + "s", "   Size", 0.5f, 2.5f, 0.05f, "x", () -> e.scale, v -> e.scale = v));
		}
		l.add(new Setting.Action("resetVanilla", "Reset the vanilla HUD", () -> { for (VanillaElement e : VanillaElement.values()) e.reset(); }));
		return l;
	}

	private static String cap(String s) {
		return s.charAt(0) + s.substring(1).toLowerCase(Locale.ROOT);
	}

	@SuppressWarnings({"unchecked", "rawtypes"})
	private static Setting<?> enumOption(String label, OptionInstance opt) {
		Object cur = opt.get();
		Object[] values = cur.getClass().getEnumConstants();
		if (values == null) values = ((Enum) cur).getDeclaringClass().getEnumConstants();
		Object[] vals = values;
		String[] names = new String[vals.length];
		for (int i = 0; i < vals.length; i++) names[i] = cap(((Enum) vals[i]).name().replace('_', ' '));
		return new Setting.Choice(label, label, names, () -> {
			Object c = opt.get();
			for (int i = 0; i < vals.length; i++) if (vals[i] == c) return i;
			return 0;
		}, i -> opt.set(vals[i]));
	}

	// ---- the one-click setups: frame rate, VSync and mouse input only, never anything you can see ----
	/** The picked setup stays selected while its settings are still in place. */
	private List<Setting<?>> buildPerformance() {
		var o = minecraft.options;
		List<Setting<?>> l = new ArrayList<>();
		int hz = Math.max(60, minecraft.getWindow().getRefreshRate());
		int cap = Math.max(30, Math.min(250, ((hz - 3) / 10) * 10)); // Minecraft's limit moves in steps of 10
		l.add(new Setting.Header("Quick setup"));
		l.add(new Setting.Card("pLat", "Lowest latency", () -> "Unlimited FPS, no VSync, direct mouse input. Looks unchanged",
				() -> com.vantaclient.perf.Modes.picked("latency") && com.vantaclient.perf.Modes.unlimited(minecraft), () -> com.vantaclient.perf.Modes.lowestLatency(minecraft)).tag("PvP"));
		l.add(new Setting.Card("pHigh", "High FPS + lowest latency", () -> "Unlimited FPS, direct mouse input, no clouds, fewer particles, no entity shadows",
				() -> com.vantaclient.perf.Modes.picked("high") && com.vantaclient.perf.Modes.unlimited(minecraft) && com.vantaclient.perf.Modes.highLook(minecraft), () -> com.vantaclient.perf.Modes.highFps(minecraft)).tag("Default"));
		l.add(new Setting.Card("pSteady", "Steady FPS + lowest latency", () -> "Capped at " + com.vantaclient.perf.Modes.steadyCap(minecraft) + " FPS to match your " + Math.max(60, minecraft.getWindow().getRefreshRate()) + " Hz screen, no VSync, direct mouse input",
				() -> com.vantaclient.perf.Modes.picked("steady") && o.framerateLimit().get() == com.vantaclient.perf.Modes.steadyCap(minecraft) && !o.enableVsync().get(), () -> com.vantaclient.perf.Modes.steady(minecraft)));
		l.add(new Setting.Card("pRestore", "Restore visuals", () -> com.vantaclient.perf.Visuals.changed(minecraft) ? "Turns smooth lighting, mipmaps, full entity distance and see-through leaves back on" : "Nothing to restore: your game looks as intended",
				() -> false, () -> { com.vantaclient.perf.Modes.leaveHigh(minecraft); com.vantaclient.perf.Visuals.restore(minecraft); com.vantaclient.config.VantaConfig.get().perfPreset = ""; com.vantaclient.perf.Modes.lowestLatency(minecraft); }));
		l.add(new Setting.Header("Benchmark"));
		l.add(new Setting.Card("bench", inWorld() ? "Run the 30-second benchmark" : "Run the 30-second benchmark (opens a test world)",
				() -> com.vantaclient.perf.Benchmark.lastResult != null ? "Last: " + com.vantaclient.perf.Benchmark.lastResult : "Average FPS, 1% and 0.1% lows and stutters, shown in chat",
				() -> false, () -> { minecraft.setScreen(null); com.vantaclient.perf.Benchmark.startAnywhere(minecraft); }));
		l.add(new Setting.Header("Video settings"));
		l.add(new Setting.Num("rd", "Render distance", 2, 32, 1, " chunks", () -> (float) o.renderDistance().get(), v -> o.renderDistance().set(Math.round(v))));
		l.add(new Setting.Num("sd", "Simulation distance", 5, 32, 1, " chunks", () -> (float) o.simulationDistance().get(), v -> o.simulationDistance().set(Math.round(v))));
		l.add(new Setting.Num("fps", "Max FPS", 10, 260, 10, "", () -> (float) o.framerateLimit().get(), v -> o.framerateLimit().set(Math.round(v))).maxLabel("Unlimited"));
		l.add(new Setting.Bool("room", "Smooth picture", () -> VantaConfig.get().windowRoom, v -> VantaConfig.get().windowRoom = v));
		l.add(new Setting.Bool("vsync", "VSync", () -> o.enableVsync().get(), v -> o.enableVsync().set(v)));
		l.add(enumOption("Graphics", o.graphicsPreset()));
		l.add(enumOption("Particles", o.particles()));
		l.add(enumOption("Clouds", o.cloudStatus()));
		l.add(new Setting.Bool("shadows", "Entity shadows", () -> o.entityShadows().get(), v -> o.entityShadows().set(v)));
		l.add(new Setting.Num("blend", "Biome blend", 0, 7, 1, "", () -> (float) o.biomeBlendRadius().get(), v -> o.biomeBlendRadius().set(Math.round(v))));
		l.add(new Setting.Bool("bob", "View bobbing", () -> o.bobView().get(), v -> o.bobView().set(v)));
		l.add(enumOption("Reduce FPS when", o.inactivityFpsLimit()));
		return l;
	}

	private List<Setting<?>> buildLook() {
		var c = VantaConfig.get();
		List<Setting<?>> l = new ArrayList<>();
		l.add(new Setting.Header("Main menu"));
		l.add(new Setting.Bool("hide", "Hide the client on Minecraft's menus", () -> c.hideClient, v -> c.hideClient = v));
		l.add(new Setting.Bool("title", "Vanta buttons on the main and game menu", () -> c.titleScreen, v -> c.titleScreen = v).when(() -> !c.hideClient));
		l.add(new Setting.Bool("logo", "Vanta logo in menu corners", () -> c.cornerLogo, v -> c.cornerLogo = v).when(() -> !c.hideClient));
		l.add(new Setting.Header("Colours and shape"));
		l.add(new Setting.Color("accent", "Accent colour", () -> c.accent, v -> c.accent = v | 0xFF000000));
		l.add(new Setting.Num("roundness", "Corner roundness", 0f, 1.5f, 0.25f, "x", () -> c.roundness, v -> c.roundness = v));
		l.add(new Setting.Num("opacity", "Panel opacity", 0.6f, 1f, 0.05f, "", () -> c.panelOpacity, v -> c.panelOpacity = v));
		l.add(new Setting.Bool("blur", "Blur the game behind menus", () -> c.menuBlur, v -> c.menuBlur = v));
		l.add(new Setting.Header("Fonts"));
		l.add(new Setting.Choice("menuFont", "Menu font", new String[]{"Vanta", "Minecraft / resource pack"},
				() -> c.minecraftMenus ? 1 : 0, v -> { c.minecraftMenus = v == 1; Ui.minecraftFont = c.minecraftMenus; }));
		l.add(new Setting.Choice("hudFont", "HUD font (all modules)", new String[]{"Vanta", "Minecraft / resource pack"},
				() -> Hud.MODULES.stream().allMatch(m -> m.vantaFont) ? 0 : 1,
				v -> { for (HudModule m : Hud.MODULES) m.vantaFont = v == 0; }));
		l.add(new Setting.Header("Window"));
		l.add(new Setting.Choice("titleBar", "Title bar colour", com.vantaclient.util.TitleBar.NAMES, () -> c.titleBar, v -> c.titleBar = v));
		l.add(new Setting.Color("titleBarColor", "Own title bar colour", () -> c.titleBarColor, v -> c.titleBarColor = v | 0xFF000000).when(() -> c.titleBar == 4));
		l.add(new Setting.Header("HUD"));
		l.add(new Setting.Bool("snap", "Snap HUD elements while dragging", () -> c.snapping, v -> c.snapping = v));
		l.add(new Setting.Num("refresh", "HUD text updates per second", 4, 60, 1, "/s", () -> (float) c.hudRefresh, v -> c.hudRefresh = Math.round(v)));
		l.add(new Setting.Header("Friends"));
		l.add(new Setting.Bool("online", "Show friends that I'm playing", () -> c.showOnline, v -> c.showOnline = v));
		return l;
	}

	private void renderSettingsSection(GuiGraphics g, int mx, int my, int x, int y, int w, int h) {
		String title = section == Page.VANILLA ? "Hide or resize Minecraft's own HUD parts." :
				section == Page.PERFORMANCE ? "Pick a setup, test it, or change single video settings." : 
				VantaConfig.get().hideClient ? "Hidden: Minecraft's menus look untouched. Right Shift still opens this menu." : "How Vanta looks.";
		Ui.text(g, SettingsPanel.fit(title, w), x, y + 2, Ui.MUTED);
		panel.set(sectionSettings(), () -> { if (section == Page.PERFORMANCE) minecraft.options.save(); });
		panel.bounds(x - 4, y + 16, w + 8, h - 16);
		panel.render(g, mx, my);
	}

	// ---------------- actions ----------------
	private void openEditor() {
		if (inWorld()) minecraft.setScreen(new HudEditorScreen(this));
	}

	private void resetLayout() {
		minecraft.setScreen(new VantaConfirmScreen(this, "Reset the HUD?",
				"Every module turns off and goes back to its default place and style, and the vanilla HUD is restored.", () -> {
			Hud.resetAll();
			VantaConfig.get().save();
		}));
	}

	// ---------------- input ----------------
	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		int b = Keys.button(ev.button());
		if (Frame.closeHit(mx, my, px, py, pw)) { onClose(); return true; }
		if (showEdit()) {
			int ew = Frame.headerButtonWidth("Edit layout");
			if (Ui.inside(mx, my, px + pw - 34 - ew, py + 8, ew, 18)) { openEditor(); return true; }
		}
		int sy = py + Frame.HEAD + 10;
		for (Page s : pages()) {
			if (Ui.inside(mx, my, px + 8, sy, side() - 16, 22)) {
				section = s;
				open = null;
				scroll = 0;
				search.focused = false;
				return true;
			}
			sy += 25;
		}
		if (Ui.inside(mx, my, px + 8, sy, side() - 16, 22)) {
			minecraft.setScreen(new FriendsScreen(this));
			return true;
		}
		sy += 25;
		if (!inWorld() && Ui.inside(mx, my, px + 8, sy, side() - 16, 22)) {
			minecraft.setScreen(new com.mojang.realmsclient.RealmsMainScreen(this));
			return true;
		}

		int cx = contentX(), cy = contentY(), cw = contentW(), ch = contentH();
		if (open != null) {
			if (Ui.inside(mx, my, cx, cy, 90, 16)) { open = null; return true; }
			if (Ui.inside(mx, my, cx + cw - 24, cy + 21, 22, 12)) { Hud.toggle(open); return true; }
			return panel.mouseClicked(mx, my, b);
		}
		if (section == Page.HUD) {
			if (search.click(mx, my)) return true;
			if (Ui.inside(mx, my, cx + cw - 68, cy, 68, 20)) { resetLayout(); return true; }
			int top = cy + 28;
			if (my < top) return true;
			int cols = cw > 400 ? 3 : 2, gap = 6, cardW = (cw - gap * (cols - 1)) / cols;
			List<HudModule> list = shownModules();
			for (int i = 0; i < list.size(); i++) {
				int x = cx + (i % cols) * (cardW + gap);
				int y = top + (i / cols) * (CARD_H + gap) - scroll;
				if (Ui.inside(mx, my, x, y, cardW, CARD_H)) {
					HudModule m = list.get(i);
					if (Ui.inside(mx, my, x + cardW - 38, y + 3, 36, 20) && b == 0) Hud.toggle(m);
					else open = m;
					return true;
				}
			}
			return true;
		}
		if (section == Page.CROSSHAIR) return crosshair.clicked(mx, my, b);
		return panel.mouseClicked(mx, my, b);
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent ev, double dx, double dy) {
		if (section == Page.CROSSHAIR && open == null) return crosshair.dragged(ev.x(), ev.y());
		if (section == Page.HUD && open == null && search.drag(ev.x())) return true;
		if (panel.mouseDragged(ev.x(), ev.y())) return true;
		return super.mouseDragged(ev, dx, dy);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent ev) {
		if (section == Page.CROSSHAIR && open == null) return crosshair.released();
		search.release();
		if (panel.mouseReleased()) {
			if (section == Page.PERFORMANCE) minecraft.options.save();
			return true;
		}
		return super.mouseReleased(ev);
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		if (section == Page.CROSSHAIR && open == null) return crosshair.scrolled(mx, my, sy);
		if (open != null || section != Page.HUD) return panel.mouseScrolled(mx, my, sy);
		scroll -= (int) (sy * 20);
		return true;
	}

	@Override
	public boolean charTyped(CharacterEvent ev) {
		if (panel.isTyping() && panel.charTyped(ev.codepointAsString())) return true;
		if (section == Page.HUD && open == null) {
			String c = ev.codepointAsString();
			if (!c.isBlank() || !search.text.isEmpty()) {
				search.focused = true;
				search.type(c);
				scroll = 0;
			}
			return true;
		}
		return super.charTyped(ev);
	}

	@Override
	public boolean keyPressed(KeyEvent ev) {
		if (panel.isTyping()) return panel.keyPressed(ev);
		int k = Keys.of(ev);
		if (k == 344) { onClose(); return true; } // Right Shift closes
		if (section == Page.HUD && open == null && (search.focused || k == 259 && !search.text.isEmpty())) { // Backspace also without a click into it
			search.focused = true;
			if (search.key(ev)) { scroll = 0; return true; }
		}
		if (k == 256 && open != null) { open = null; return true; }
		if (k == 256 && (search.focused || !search.text.isEmpty())) { search.text = ""; search.focused = false; return true; }
		return super.keyPressed(ev);
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	/** Developer self-test: a module's settings. */
	public SettingsPanel openForTest(HudModule m) { section = Page.HUD; open = m; return panel; }

	/** Developer self-test: clicks into the search in front of a character. */
	public void searchClickForTest(int i) { search.click(search.edit.xOf(i), search.y + 5); search.release(); }

	/** Developer self-test: what the module search holds. */
	public String searchedForTest() { return search.text; }

	/** Developer self-test: type into the module search. */
	public void searchForTest(String q) {
		search.text = q;
		search.focused = true;
	}

	@Override
	public void removed() {
		VantaConfig.get().save();
	}
}
