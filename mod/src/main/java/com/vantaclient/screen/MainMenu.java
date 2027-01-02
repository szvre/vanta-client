package com.vantaclient.screen;

import com.vantaclient.config.VantaConfig;
import com.vantaclient.util.Ui;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.LogoRenderer;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.narration.NarratedElementType;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.multiplayer.SafetyScreen;
import net.minecraft.client.gui.screens.options.AccessibilityOptionsScreen;
import net.minecraft.client.gui.screens.packs.PackSelectionScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.input.MouseButtonEvent;
import com.google.gson.JsonParser;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.world.entity.player.PlayerSkin;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Vanta's own main menus. Everything is laid out on a canvas 1080 high (as wide as the window) and
 * scaled to it, so a design looks the same at every window size and GUI scale. The Classic style
 * isn't here: that is Minecraft's own screen with TitleLayout's buttons beside it.
 */
public final class MainMenu {
	public record Style(String id, String name) {}

	public static final List<Style> STYLES = List.of(
			new Style("rail", "Side buttons"),
			new Style("centred", "Centred"),
			new Style("cinematic", "Cinematic"),
			new Style("minecraft", "Minecraft style"),
			new Style("side", "Side card"),
			new Style("mono", "Black and white"),
			new Style("bar", "Bottom bar"),
			new Style("classic", "Classic"),
			new Style("original", "Original Minecraft"));

	public static int styleIndex() {
		for (int i = 0; i < STYLES.size(); i++) if (STYLES.get(i).id().equals(VantaConfig.get().menuStyle)) return i;
		return 0;
	}

	// ---------------- the design picked in the launcher (Settings > Main menu) ----------------
	/** The launcher names the file; a game started some other way looks where the launcher keeps it. */
	private static Path choiceFile() {
		String p = System.getProperty("vanta.menu"), home = System.getenv("APPDATA");
		if (p != null && !p.isBlank()) return Path.of(p);
		return home == null ? null : Path.of(home, "VantaClient", "menu.json");
	}
	private static final Path CHOICE = choiceFile();
	private static long choiceTime, checkedAt;

	/** Reads the launcher's choice if it changed since the last look; true when the design is another one now. */
	public static boolean syncDesign() {
		checkedAt = System.currentTimeMillis();
		try {
			if (CHOICE == null || !Files.isRegularFile(CHOICE)) return false;
			long t = Files.getLastModifiedTime(CHOICE).toMillis();
			if (t == choiceTime) return false;
			choiceTime = t;
			String id = JsonParser.parseString(Files.readString(CHOICE)).getAsJsonObject().get("design").getAsString();
			VantaConfig c = VantaConfig.get();
			if (id.equals(c.menuStyle) || STYLES.stream().noneMatch(s -> s.id().equals(id))) return false;
			c.menuStyle = id;
			return true;
		} catch (Exception e) {
			return false; // half written or not ours: the design stays as it is
		}
	}

	/** While the main menu is open: picking another design in the launcher shows at once. */
	public static void watchDesign(Screen title) {
		if (System.currentTimeMillis() - checkedAt < 700 || !syncDesign()) return;
		Minecraft mc = Minecraft.getInstance();
		mc.execute(() -> { if (mc.screen == title) mc.setScreen(title); });
	}

	/** One of Vanta's designs is on (not Classic or Original, not hidden, no Essential). */
	public static boolean active() { return TitleLayout.enabled() && !STYLES.get(styleIndex()).id().equals("classic") && !original(); }

	/** Minecraft's own main menu, with nothing of Vanta on it. The game menu keeps its Vanta buttons. */
	public static boolean original() { return STYLES.get(styleIndex()).id().equals("original"); }

	/** Minecraft's moving background picture. */
	public static final Identifier PANORAMA = Identifier.withDefaultNamespace("textures/gui/title/background/panorama");
	/** How it was loaded last (see PanoramaMixin). */
	public static volatile boolean panoramaIsGrey;
	public static boolean greyPanorama() { return active() && STYLES.get(styleIndex()).id().equals("mono"); }
	/** Loads the background again when it has to lose its colours, or get them back. */
	public static void syncPanorama() {
		if (panoramaIsGrey == greyPanorama()) return;
		com.vantaclient.compat.Tex.reloadPanorama();
	}

	/**
	 * Mod Menu puts a button on the title screen and the game menu. Vanta's designs have their own, and
	 * with the client hidden there is none at all. Only for this session: its settings file isn't changed.
	 */
	private static Boolean modMenuTitle, modMenuPause;
	public static void syncModMenu() {
		if (!Shortcuts.hasModMenu()) return;
		try {
			Class<?> c = Class.forName("com.terraformersmc.modmenu.config.ModMenuConfig");
			boolean hide = VantaConfig.get().hideClient;
			// Classic has its own Mods button too, in the place Realms leaves free
			modMenuTitle = flag(c, "MODIFY_TITLE_SCREEN", modMenuTitle, hide || original() || TitleLayout.enabled() && (active() || !VantaConfig.get().realmsButton));
			modMenuPause = flag(c, "MODIFY_GAME_MENU", modMenuPause, hide);
		} catch (ReflectiveOperationException | LinkageError ignored) {
			// another Mod Menu version: its button stays
		}
	}

	private static Boolean flag(Class<?> c, String name, Boolean own, boolean off) throws ReflectiveOperationException {
		Object o = c.getField(name).get(null);
		boolean now = (boolean) o.getClass().getMethod("getValue").invoke(o);
		if (own == null) own = now;
		boolean want = own && !off;
		if (now != want) o.getClass().getMethod("setValue", boolean.class).invoke(o, want);
		return own;
	}

	// ---------------- canvas ----------------
	private interface Painter { void paint(GuiGraphics g, int x, int y, int w, int h, float hover); }

	private final Minecraft mc = Minecraft.getInstance();
	private final Screen screen;
	private final Component multiplayerOff;
	private final float u; // GUI units per canvas pixel
	private final int W, H;
	/** In a small window the canvas is lower, so everything on it gets bigger: this much is saved above the buttons. */
	private final int up;
	private final int guiW, guiH;
	private final List<AbstractWidget> widgets = new ArrayList<>();
	private final String style;
	private final Supplier<PlayerSkin> skin = TitleLayout.ownSkin();
	private int[] playerShadow;
	private AvatarWidget avatar;
	private Item pressed;

	public MainMenu(Screen screen, Component multiplayerOff, int guiW, int guiH) {
		this.screen = screen;
		this.multiplayerOff = multiplayerOff;
		this.guiW = guiW;
		this.guiH = guiH;
		boolean small = small();
		H = small ? 880 : 1080;
		up = small ? 100 : 0;
		u = unit(guiW, guiH);
		W = Math.round(guiW / u);
		top = Math.round((guiH / u - H) / 2);
		style = STYLES.get(styleIndex()).id();
		switch (style) {
			case "cinematic" -> cinematic();
			case "minecraft" -> minecraft();
			case "side" -> side();
			case "mono" -> mono();
			case "bar" -> bar();
			case "rail" -> centred(true);
			default -> centred(false);
		}
	}

	private static boolean small() { return Minecraft.getInstance().getWindow().getHeight() < 800; }
	/** GUI units per canvas pixel in a window this big. */
	static float unit(int guiW, int guiH) { return small() ? Math.min(guiH / 880f, guiW / 1300f) : Math.min(guiH / 1080f, guiW / 1500f); }

	/** In a tall window the canvas sits in the middle. */
	private int top;

	public List<AbstractWidget> widgets() { return widgets; }

	private int gx(float v) { return Math.round(v * u); }
	private int gy(float v) { return Math.round((v + top) * u); }

	private final class Item extends AbstractWidget {
		private final int x, w;
		private int y, h;
		private final Painter painter;
		private final Runnable run;
		private float hover;
		private long last;

		Item(int x, int y, int w, int h, String name, Painter painter, Runnable run) {
			super(gx(x), gy(y), Math.max(1, gx(w)), Math.max(1, gx(h)), Component.literal(name));
			this.x = x; this.y = y; this.w = w; this.h = h;
			this.painter = painter;
			this.run = run;
		}
		@Override
		protected void renderWidget(GuiGraphics g, int mx, int my, float delta) {
			long now = System.nanoTime();
			float dt = Math.min(0.1f, (now - last) / 1e9f);
			last = now;
			hover += ((active && isHoveredOrFocused() ? 1f : 0f) - hover) * Math.min(1, dt * 14);
			begin(g);
			painter.paint(g, x, y, w, h, hover);
			g.pose().popMatrix();
		}
		@Override public void onClick(MouseButtonEvent ev, boolean dbl) { pressed = this; run.run(); }
		@Override public boolean keyPressed(net.minecraft.client.input.KeyEvent ev) {
			if (!active || !visible || !ev.isSelection()) return false;
			playDownSound(mc.getSoundManager());
			pressed = this;
			run.run();
			return true;
		}
		@Override public void playDownSound(net.minecraft.client.sounds.SoundManager sm) { sm.play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F)); }
		@Override protected void updateWidgetNarration(NarrationElementOutput out) { out.add(NarratedElementType.TITLE, getMessage()); }
	}

	private void begin(GuiGraphics g) {
		g.pose().pushMatrix();
		g.pose().scale(u, u);
		g.pose().translate(0, top);
	}

	private Item add(int x, int y, int w, int h, String name, Painter p, Runnable r) {
		Item i = new Item(x, y, w, h, name, p, r);
		widgets.add(i);
		return i;
	}

	/** An icon-only button shows its name when you point at it. */
	private Item tip(Item i) {
		i.setTooltip(Tooltip.create(Ui.t(i.getMessage().getString())));
		i.setTooltipDelay(java.time.Duration.ofMillis(150));
		return i;
	}

	// ---------------- drawing helpers (canvas pixels) ----------------
	private static final int[] RADII = {8, 12, 16, 20, 28};
	private static final Identifier SPOT = id("menu/spot"), WORD = tex("wordmark"), WORD_THIN = tex("wordmark_thin");
	private static Identifier id(String s) { return Identifier.fromNamespaceAndPath("vanta", s); }
	private static Identifier tex(String s) { return id("textures/gui/" + s + ".png"); }

	private static void shape(GuiGraphics g, String kind, int x, int y, int w, int h, int r, int c) {
		float want = Math.min(r * VantaConfig.get().roundness / 0.75f, Math.min(w, h) / 2f);
		int best = 0;
		for (int v : RADII) if (v <= want + 1) best = v;
		if (best == 0) {
			if (kind.equals("r")) g.fill(x, y, x + w, y + h, c);
			else Ui.pixelOutline(g, x, y, w, h, 0, c);
		} else g.blitSprite(RenderPipelines.GUI_TEXTURED, id("menu/" + kind + best), x, y, w, h, c);
	}
	static void round(GuiGraphics g, int x, int y, int w, int h, int r, int c) { shape(g, "r", x, y, w, h, r, c); }
	static void ring(GuiGraphics g, int x, int y, int w, int h, int r, int c) { shape(g, "o", x, y, w, h, r, c); }
	static void spot(GuiGraphics g, int x, int y, int w, int h, int c) { g.blitSprite(RenderPipelines.GUI_TEXTURED, SPOT, x, y, w, h, c); }
	static void icon(GuiGraphics g, String n, float cx, float cy, int size, int c) { icon(g, n, cx, cy, size, false, c); }
	/** @param sharp from the larger pictures, for icons bigger than those of the main menu */
	private static void icon(GuiGraphics g, String n, float cx, float cy, int size, boolean sharp, int c) {
		if (n.equals("vanta")) { // the real logo in white, a little bigger than the line icons
			int s = Math.round(size * 1.2f);
			logo(g, VantaBadge.WHITE, cx - s / 2f, cy - s / 2f, s);
			return;
		}
		g.pose().pushMatrix();
		g.pose().translate(cx - size / 2f, cy - size / 2f);
		g.blitSprite(RenderPipelines.GUI_TEXTURED, id((sharp ? "icon/" : "menu/") + n), 0, 0, size, size, c);
		g.pose().popMatrix();
	}
	/** Left to right colour change. */
	private static void sideways(GuiGraphics g, float x, float y, int w, int h, int left, int right) {
		g.pose().pushMatrix();
		g.pose().translate(x, y + h);
		g.pose().rotate((float) (-Math.PI / 2));
		g.fillGradient(0, 0, h, w, left, right);
		g.pose().popMatrix();
	}
	/** Text with its capitals centred on cy; size as in CSS. */
	static void text(GuiGraphics g, String s, float x, float cy, float size, int c, boolean bold) {
		float f = size / 9f;
		g.pose().pushMatrix();
		g.pose().translate(x, cy - 3.73f * f);
		g.pose().scale(f, f);
		if (bold) Ui.textBold(g, s, 0, 0, c);
		else Ui.text(g, s, 0, 0, c);
		g.pose().popMatrix();
	}
	static float width(String s, float size, boolean bold) { return (bold ? Ui.widthBold(s) : Ui.width(s)) * size / 9f; }
	static void centre(GuiGraphics g, String s, float cx, float cy, float size, int c, boolean bold) { text(g, s, cx - width(s, size, bold) / 2, cy, size, c, bold); }
	static String fit(String s, float size, boolean bold, float max) {
		if (width(s, size, bold) <= max) return s;
		int n = s.length();
		while (n > 1 && width(s.substring(0, n) + "…", size, bold) > max) n--;
		return s.substring(0, n).stripTrailing() + "…";
	}
	// ---- player names: Minecraft's own font, as above a player's head ----
	/** Screen pixels per canvas pixel. */
	private static float real() {
		var w = Minecraft.getInstance().getWindow();
		return unit(w.getGuiScaledWidth(), w.getGuiScaledHeight()) * (float) w.getGuiScale();
	}
	/** Canvas pixels per font pixel: always whole screen pixels, so the letters stay square. */
	private static float nameScale(float size) { float r = real(); return Math.max(1, Math.round(size / 9f * r)) / r; }
	static float nameWidth(String s, float size) { return (Ui.font().width(s) - 1) * nameScale(size); }
	static String fitName(String s, float size, float max) {
		if (nameWidth(s, size) <= max) return s;
		int n = s.length();
		while (n > 1 && nameWidth(s.substring(0, n) + "…", size) > max) n--;
		return s.substring(0, n) + "…";
	}
	/** A player's name with its capitals centred on cy. */
	static void name(GuiGraphics g, String s, float x, float cy, float size, int c) {
		float f = nameScale(size), r = real();
		g.pose().pushMatrix();
		g.pose().translate(Math.round(x * r) / r, Math.round((cy - 3.5f * f) * r) / r);
		g.pose().scale(f, f);
		g.drawString(Ui.font(), s, 0, 0, c, false);
		g.pose().popMatrix();
	}
	private static void logo(GuiGraphics g, float x, float y, int size) { logo(g, VantaBadge.LOGO, x, y, size); }
	private static void logo(GuiGraphics g, Identifier tex, float x, float y, int size) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.blit(RenderPipelines.GUI_TEXTURED, tex, 0, 0, 0f, 0f, size, size, 128, 128, 128, 128);
		g.pose().popMatrix();
	}
	/** The name as a picture, its letters {@code w} wide in all, centred on cy. */
	private static void word(GuiGraphics g, boolean thin, float x, float cy, int w, int c) {
		int h = Math.round(w * 200 / 1024f);
		// the letters stand on the bottom of the picture
		float cap = w * (thin ? CAP_THIN : CAP) / 1024f, base = w * 6 * (thin ? CAP_THIN : CAP) / (190 * 0.727f) / 1024f;
		g.pose().pushMatrix();
		g.pose().translate(x, cy + cap / 2 + base - h);
		g.blit(RenderPipelines.GUI_TEXTURED, thin ? WORD_THIN : WORD, 0, 0, 0f, 0f, w, h, 1024, 200, 1024, 200, c);
		g.pose().popMatrix();
	}
	private static final float CAP = 164.2f, CAP_THIN = 171.2f;

	private void face(GuiGraphics g, int x, int y, int size) { PlayerFaceRenderer.draw(g, skin.get(), x, y, size); }

	private static int light() { return Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.35f); }
	/** Black or white, whichever reads better on the accent colour. */
	private static int onAccent() {
		int a = Ui.accent();
		return 0.299 * (a >> 16 & 255) + 0.587 * (a >> 8 & 255) + 0.114 * (a & 255) > 120 ? 0xFF0A0C1A : 0xFFFFFFFF;
	}

	// ---------------- what the buttons do ----------------
	private void single() { mc.setScreen(new SelectWorldScreen(screen)); }
	private void multi() { mc.setScreen(mc.options.skipMultiplayerWarning ? new JoinMultiplayerScreen(screen) : new SafetyScreen(screen)); }
	private void mods() { Shortcuts.openMods(screen); }
	private void options() { mc.setScreen(new OptionsScreen(screen, mc.options)); }
	private void quit() { mc.stop(); }
	private void vanta() { mc.setScreen(new VantaMenuScreen(screen)); }
	private void wardrobe() { mc.setScreen(new WardrobeScreen(screen)); }
	private void friends() { mc.setScreen(new FriendsScreen(screen)); }
	private void photos() { mc.setScreen(new ScreenshotsScreen(screen)); }
	/** The account menu opens out of the button that was pressed. */
	private void account() { mc.setScreen(new AccountScreen(screen, pressed)); }
	/** The same list as Options > Resource Packs; "Done" comes back here with the packs switched. */
	private void packs() {
		mc.setScreen(new PackSelectionScreen(mc.getResourcePackRepository(), r -> { mc.options.updateResourcePacks(r); mc.setScreen(screen); }, mc.getResourcePackDirectory(), Component.translatable("resourcePack.title")));
	}
	private void access() { mc.setScreen(new AccessibilityOptionsScreen(screen, mc.options)); }

	private String name() { return mc.getUser().getName(); }
	private static String version() { return "Minecraft " + SharedConstants.getCurrentVersion().name() + "  ·  © Mojang AB"; }

	/** The multiplayer button goes grey, with the reason, when the account may not play online. */
	private Item online(Item i) {
		if (multiplayerOff != null) {
			i.active = false;
			i.setTooltip(Tooltip.create(multiplayerOff));
		}
		return i;
	}

	/** The server you played on last, whichever way you joined it. */
	private ServerData lastServer() { return multiplayerOff != null ? null : com.vantaclient.util.LastServer.get(mc); }
	private void join(ServerData d) {
		ConnectScreen.startConnecting(screen, mc, ServerAddress.parseString(d.ip), d, false, null);
	}

	// ---------------- shared parts ----------------
	private void player(int x, int y, int h) {
		int w = Math.round(h * 0.62f);
		playerShadow = new int[]{x - w / 6, y + h - Math.round(h * 0.085f), w + w / 3, Math.round(h * 0.1f)};
		avatar = new AvatarWidget(gx(x), gy(y), gx(w), gx(h), skin);
		widgets.add(avatar);
	}

	/** Your name the way the game shows it above a player: Minecraft's font on a see-through black strip. */
	/** In the game the tag floats a fifth of a block above the head (a player is just under two blocks tall). */
	private static final float TAG_GAP = 0.055f;
	private void nameTag(GuiGraphics g, float cx, float bottom, float size, float max) {
		String n = name();
		int w = mc.font.width(n);
		// whole screen pixels per font pixel, so the letters stay square
		float real = u * (float) mc.getWindow().getGuiScale();
		float s = Math.max(1, Math.round(Math.min(size, max / (w + 2)) * real)) / real;
		g.pose().pushMatrix();
		g.pose().translate(Math.round((cx - w * s / 2) * real) / real, Math.round((bottom - 9 * s) * real) / real);
		g.pose().scale(s, s);
		g.fill(-1, -1, w + 1, 9, 0x59000000);
		g.drawString(mc.font, n, 0, 0, 0xFFFFFFFF, false);
		g.pose().popMatrix();
	}

	private void accountChip(int right, int y) {
		String n = fitName(name(), 18, 260);
		int w = 74 + Math.round(nameWidth(n, 18)) + 40;
		tip(add(right - w, y, w, 58, "Switch account", (g, x, yy, ww, hh, hv) -> {
			round(g, x, yy, ww, hh, 16, Ui.mix(0xC20B0D16, 0xE01A1D2C, hv));
			ring(g, x, yy, ww, hh, 16, Ui.mix(0x1FFFFFFF, 0x55FFFFFF, hv));
			face(g, x + 9, yy + 9, 40);
			name(g, n, x + 62, yy + hh / 2f, 18, 0xFFF2F3F8);
			icon(g, "chevron-down", x + ww - 24, yy + hh / 2f + 1, 18, 0xFF8D91A6);
		}, this::account));
	}

	/** Resource packs, accessibility and the version, bottom left. */
	private void corner(int x, int cy) {
		String[][] l = {{"palette", "Resource packs"}, {"person-standing", "Accessibility"}};
		for (int i = 0; i < 2; i++) {
			String ic = l[i][0];
			tip(add(x - 8 + i * 42, cy - 19, 38, 38, l[i][1], (g, xx, yy, w, h, hv) -> {
				if (hv > 0.02f) round(g, xx, yy, w, h, 12, Ui.alpha(0xFFFFFFFF, Math.round(30 * hv)));
				icon(g, ic, xx + 19, yy + 19, 22, Ui.mix(0xFFA5A9BD, 0xFFFFFFFF, hv));
			}, i == 0 ? this::packs : this::access));
		}
		decor.add(g -> text(g, version(), x + 86, cy, 15, 0xFF858A9E, false));
	}

	private final List<Consumer<GuiGraphics>> decor = new ArrayList<>();

	private Painter glass(String icon, String label, int size, int r) {
		return (g, x, y, w, h, hv) -> {
			round(g, x, y, w, h, r, Ui.mix(0xC70B0D16, 0xE81C2033, hv));
			ring(g, x, y, w, h, r, Ui.mix(0x24FFFFFF, Ui.alpha(Ui.accent(), 0xD0), hv));
			label(g, icon, label, x, y, w, h, size, Ui.mix(light(), 0xFFFFFFFF, hv), 0xFFF2F3F8);
		};
	}
	private Painter primary(String icon, String label, int size, int r) {
		return (g, x, y, w, h, hv) -> {
			spot(g, x - 40, y - 26, w + 80, h + 76, Ui.alpha(Ui.accent(), Math.round(70 + 60 * hv)));
			round(g, x, y, w, h, r, Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.14f * hv));
			ring(g, x, y, w, h, r, 0x55FFFFFF);
			label(g, icon, label, x, y, w, h, size, onAccent(), onAccent());
		};
	}
	private static void label(GuiGraphics g, String icon, String label, int x, int y, int w, int h, int size, int ic, int tc) {
		float tw = width(label, size, true), all = tw + (icon == null ? 0 : 36), sx = x + (w - all) / 2;
		if (icon != null) {
			icon(g, icon, sx + 11, y + h / 2f, 22, ic);
			sx += 36;
		}
		text(g, label, sx, y + h / 2f, size, tc, true);
	}

	// ---------------- B: centred (the default) ----------------
	/** @param rail the small buttons stand in a column on the right, opposite your player, instead of at the bottom */
	private void centred(boolean rail) {
		int cx = W / 2, down = (rail ? 44 : 38) - up; // with nothing at the bottom the middle sits a little lower
		back = g -> {
			g.fill(0, -top, W + 2, H + top + 2, 0x59050610);
			spot(g, cx - 620, 60, 1240, 1000, 0x9905060C);
			g.fillGradient(0, H - 330, W + 2, H + top + 2, 0x0005060C, 0xC005060C);
			logo(g, cx - 62, 150 + down, 124);
			word(g, false, cx - 178, 328 + down, 356, 0xFFFFFFFF);
		};
		ServerData last = lastServer();
		int x = cx - 240, y = 428 + down;
		add(x, y, 480, 66, "Singleplayer", primary("user", "Singleplayer", 21, 16), this::single);
		online(add(x, y + 80, 480, 66, "Multiplayer", glass("users", "Multiplayer", 21, 16), this::multi));
		add(x, y + 160, 233, 66, "Mods", glass("package", "Mods", 21, 16), this::mods);
		add(x + 247, y + 160, 233, 66, "Options", glass("settings", "Options", 21, 16), this::options);
		if (last != null) {
			String s = fit(last.name, 17, true, 300);
			add(x, y + 240, 480, 56, "Rejoin " + last.name, (g, xx, yy, w, h, hv) -> {
				round(g, xx, yy, w, h, 16, Ui.mix(0x8C0B0D16, 0xE01C2033, hv));
				ring(g, xx, yy, w, h, 16, Ui.mix(0x18FFFFFF, Ui.alpha(Ui.accent(), 0xB0), hv));
				float tw = width("Rejoin ", 17, false) + width(s, 17, true) + 30, sx = xx + (w - tw) / 2;
				icon(g, "play", sx + 9, yy + h / 2f, 18, Ui.mix(0xFF8D91A6, light(), hv));
				text(g, "Rejoin ", sx + 30, yy + h / 2f, 17, 0xFFA0A4B8, false);
				text(g, s, sx + 30 + width("Rejoin ", 17, false), yy + h / 2f, 17, 0xFFE4E6F0, true);
			}, () -> join(last));
		}
		// everything else in one dock
		Object[][] dock = {{"vanta", "Vanta menu", (Runnable) this::vanta}, {"shirt", "Wardrobe", (Runnable) this::wardrobe}, {"users", "Friends", (Runnable) this::friends},
				{"image", "Screenshots", (Runnable) this::photos}, {"palette", "Resource packs", (Runnable) this::packs}, {"person-standing", "Accessibility", (Runnable) this::access}, {"power", "Quit game", (Runnable) this::quit}};
		int len = (dock.length - 1) * 66 + 80, space = x - 40;
		int dw = rail ? 80 : len, dh = rail ? len : 80;
		int dx = rail ? W - Math.round(space * 0.54f) - 40 : cx - dw / 2, dy = rail ? 543 - up - dh / 2 : H - 136; // at the side: from the player's head to the feet
		decor.add(g -> {
			dockBack(g, dx, dy, dw, dh);
			centre(g, version(), cx, H - 30, 14, 0xFF7C8196, false);
		});
		dock(dock, dx, dy, rail);
		// your player on the left, in the middle of the space beside the buttons
		if (space > 330) {
			int h = Math.min(510, Math.round(space / 0.85f)), pw = Math.round(h * 0.62f), px = Math.round(space * 0.54f) - pw / 2, py = 288 - up + (510 - h) / 2;
			player(px, py, h);
			decor.add(g -> nameTag(g, px + pw / 2f, py - h * TAG_GAP, 4, space - 60));
		}
		accountChip(W - 48, 44);
	}

	private static void dockBack(GuiGraphics g, int x, int y, int w, int h) {
		round(g, x, y, w, h, 20, 0xCC0B0D16);
		ring(g, x, y, w, h, 20, 0x1FFFFFFF);
	}
	/** An icon with a light square of this size behind it when pointed at. "face" is your own head. */
	private Painter small(String ic, int square, int size) {
		boolean off = ic.equals("power"), sharp = size * u * mc.getWindow().getGuiScale() > 40;
		return (g, x, y, w, h, hv) -> {
			if (hv > 0.02f) round(g, x + (w - square) / 2, y + (h - square) / 2, square, square, 16, off ? Ui.alpha(0xFFF87171, Math.round(0x40 * hv)) : Ui.alpha(0xFFFFFFFF, Math.round(28 * hv)));
			if (ic.equals("face")) face(g, x + (w - size) / 2, y + (h - size) / 2, size);
			else icon(g, ic, x + w / 2f, y + h / 2f, size, sharp, Ui.mix(0xFFC5C8D8, off ? 0xFFFFA0A0 : 0xFFFFFFFF, hv));
		};
	}
	/** The small buttons on it: icon, name, what it does. */
	private void dock(Object[][] dock, int dx, int dy, boolean down) {
		for (int i = 0; i < dock.length; i++) {
			String ic = (String) dock[i][0];
			tip(add(dx + 10 + (down ? 0 : i * 66), dy + 10 + (down ? i * 66 : 0), 60, 60, (String) dock[i][1], small(ic, 60, ic.equals("face") ? 28 : 26), (Runnable) dock[i][2]));
		}
	}

	// ---------------- the game menu ----------------
	/**
	 * The main menu's bar for the game menu (Esc). It belongs to Minecraft's own buttons there: it grows with
	 * the GUI scale and reaches from their first to their last one, and a little further.
	 * Empty when there is no room.
	 */
	public static List<AbstractWidget> pauseBar(Screen screen, int guiW, int guiH) { return new MainMenu(screen, guiW, guiH).widgets; }

	private static final int Q = 4; // canvas pixels per GUI unit here

	private MainMenu(Screen screen, int guiW, int guiH) {
		this.screen = screen;
		this.multiplayerOff = null;
		this.guiW = guiW;
		this.guiH = guiH;
		u = 1f / Q;
		W = guiW * Q;
		H = guiH * Q;
		up = 0;
		style = "pause";
		Object[][] dock = {{"vanta", "Vanta menu", (Runnable) this::vanta}, {"layout-dashboard", "Edit HUD", (Runnable) () -> mc.setScreen(new HudEditorScreen(screen))}, {"shirt", "Wardrobe", (Runnable) this::wardrobe},
				{"users", "Friends", (Runnable) this::friends}, {"image", "Screenshots", (Runnable) this::photos}, {"face", "Account", (Runnable) this::account}};
		int w = 24;
		// never over Minecraft's buttons or the icons other mods put beside them, else a little nearer to them than to the edge
		int edge = guiW / 2 + 102, x = Math.max(guiW / 2 + 128, edge + Math.round((guiW - edge) * 0.4f) - w / 2);
		if (x + w + 4 > guiW) return;
		top = 0;
		Item panel = add(x * Q, 0, w * Q, Q, "", (g, xx, yy, ww, hh, hv) -> dockBack(g, xx, yy, ww, hh), () -> {});
		panel.active = false;
		for (Object[] d : dock) tip(add(x * Q, 0, w * Q, Q, (String) d[1], small((String) d[0], 17 * Q, 12 * Q), (Runnable) d[2]));
		// drawn first, so the bar is where the buttons are now: Mod Menu moves them after this screen is made
		widgets.set(0, new Follow(panel));
		level(panel);
	}

	private int barY = -1, barH;
	/** The bar is this much longer than the buttons, above and below. */
	public static final int OVER = 6;

	/** Spreads the bar from the top of Minecraft's first button to the bottom of its last one. */
	private void level(Item panel) {
		int a = Integer.MAX_VALUE, b = 0, n = widgets.size() - 1;
		for (var c : screen.children()) if (c instanceof net.minecraft.client.gui.components.Button v && v.visible && v.getWidth() >= 90 && Math.abs(v.getX() + v.getWidth() / 2 - guiW / 2) < 60) {
			a = Math.min(a, v.getY());
			b = Math.max(b, v.getY() + v.getHeight());
		}
		if (b == 0) a = b = guiH / 2;
		int least = n * 15 + 4; // too few buttons to stand beside: around their middle
		if (b - a < least) {
			a = Math.max(2, (a + b - least) / 2);
			b = a + least;
		}
		a -= OVER;
		b += OVER;
		if (a == barY && b - a == barH) return;
		barY = a;
		barH = b - a;
		place(panel, a * Q, barH * Q);
		float each = (barH * Q - 4f * Q) / n;
		for (int i = 0; i < n; i++) {
			int from = Math.round(i * each), to = Math.round((i + 1) * each);
			place((Item) widgets.get(i + 1), (a + 2) * Q + from, to - from);
		}
	}
	private void place(Item i, int y, int h) {
		i.y = y;
		i.h = h;
		i.setY(gy(y));
		i.setHeight(Math.max(1, gy(y + h) - gy(y)));
	}

	/** The panel behind the bar. */
	private final class Follow extends AbstractWidget {
		private final Item panel;
		Follow(Item panel) {
			super(panel.getX(), 0, panel.getWidth(), 1, Component.empty());
			this.panel = panel;
			active = false;
		}
		@Override
		protected void renderWidget(GuiGraphics g, int mx, int my, float delta) {
			level(panel);
			panel.renderWidget(g, mx, my, delta);
		}
		private MainMenu menu() { return MainMenu.this; }
		@Override public boolean isMouseOver(double mx, double my) { return false; }
		@Override protected void updateWidgetNarration(NarrationElementOutput out) {}
	}
	/** Top and height of the bar, for the self-test. */
	public static int[] barAt(AbstractWidget w) { return w instanceof Follow f ? new int[]{f.menu().barY, f.menu().barH} : null; }

	// ---------------- A: cinematic ----------------
	private void cinematic() {
		back = g -> {
			sideways(g, 0, -top, Math.round(W * 0.62f), H + 2 * top + 2, 0xF005060C, 0x0005060C);
			g.fillGradient(0, H - 330, W + 2, H + top + 2, 0x0005060C, 0xD005060C);
			logo(g, 110, 90 - up / 2, 76);
			word(g, false, 208, 129 - up / 2, 262, 0xFFFFFFFF);
		};
		String[] names = {"Singleplayer", "Multiplayer", "Mods", "Options", "Quit"};
		Runnable[] runs = {this::single, this::multi, this::mods, this::options, this::quit};
		for (int i = 0; i < names.length; i++) {
			String n = names[i];
			boolean first = i == 0;
			Item it = add(0, 316 - up + i * 82, 720, 78, n, (g, x, y, w, h, hv) -> {
				// the first one is lit until you point at another
				float on = first && !anyHovered() ? 1 : hv;
				if (on > 0.02f) {
					sideways(g, x, y, w, h, Ui.alpha(Ui.accent(), Math.round(0x58 * on)), Ui.alpha(Ui.accent(), 0));
					g.fill(x, y, x + Math.round(7 * on), y + h, Ui.accent());
				}
				text(g, n, 110 + 12 * on, y + h / 2f, 36 + 4 * on, Ui.mix(0xFFC9CCDB, 0xFFFFFFFF, on), true);
			}, runs[i]);
			if (i == 1) online(it);
		}
		row(W - 64, H - 106);
		corner(110, H - 72);
		ServerData last = lastServer();
		if (last != null) lastCard(last, 110, 770 - up, 440);
		int space = W - 720;
		int h = Math.min(H - 300, Math.round(space / 0.8f));
		if (h > 300) player(Math.round(W * 0.735f) - Math.round(h * 0.31f), 150 - up / 2 + (H - 300 - h) / 2, h);
		accountChip(W - 64, 52);
	}

	private boolean anyHovered() {
		for (AbstractWidget w : widgets) if (w instanceof Item i && i.x == 0 && i.isHoveredOrFocused()) return true;
		return false;
	}

	/** Vanta menu, wardrobe, friends and screenshots with their names, ending at {@code right}. */
	private void row(int right, int y) {
		String[][] l = {{"vanta", "Vanta menu"}, {"shirt", "Wardrobe"}, {"users", "Friends"}, {"image", "Screenshots"}};
		Runnable[] r = {this::vanta, this::wardrobe, this::friends, this::photos};
		int x = right;
		for (int i = l.length - 1; i >= 0; i--) {
			String ic = l[i][0], n = l[i][1];
			int w = Math.round(width(n, 17, false)) + 72;
			x -= w;
			add(x, y, w, 56, n, (g, xx, yy, ww, hh, hv) -> {
				round(g, xx, yy, ww, hh, 16, Ui.mix(0xC2090A12, 0xE81C2033, hv));
				ring(g, xx, yy, ww, hh, 16, Ui.mix(0x1FFFFFFF, Ui.alpha(Ui.accent(), 0xD0), hv));
				icon(g, ic, xx + 30, yy + 28, 21, Ui.mix(light(), 0xFFFFFFFF, hv));
				text(g, n, xx + 51, yy + 28, 17, 0xFFF2F3F8, false);
			}, r[i]);
			x -= 12;
		}
	}

	private void lastCard(ServerData d, int x, int y, int w) {
		String n = fit(d.name, 19, true, w - 210);
		add(x, y, w, 84, "Join " + d.name, (g, xx, yy, ww, hh, hv) -> {
			round(g, xx, yy, ww, hh, 20, Ui.mix(0xCC0B0D16, 0xE81A1D2C, hv));
			ring(g, xx, yy, ww, hh, 20, Ui.mix(0x1FFFFFFF, Ui.alpha(Ui.accent(), 0xB0), hv));
			round(g, xx + 16, yy + 16, 52, 52, 12, 0x14FFFFFF);
			icon(g, "server", xx + 42, yy + 42, 26, light());
			text(g, "Last played", xx + 86, yy + 30, 15, 0xFFA0A4B8, false);
			text(g, n, xx + 86, yy + 55, 19, 0xFFFFFFFF, true);
			round(g, xx + ww - 98, yy + 19, 80, 46, 12, Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.16f * hv));
			centre(g, "Join", xx + ww - 58, yy + 42, 17, onAccent(), true);
		}, () -> join(d));
	}

	// ---------------- D: Minecraft's logo with Vanta's buttons ----------------
	private void minecraft() {
		int cx = W / 2;
		back = g -> {
			g.fill(0, -top, W + 2, H + top + 2, 0x26050610);
			spot(g, cx - 560, 260, 1120, 720, 0x9905060C);
			g.fillGradient(0, H - 300, W + 2, H + top + 2, 0x0005060C, 0xC805060C);
			g.blit(RenderPipelines.GUI_TEXTURED, LogoRenderer.MINECRAFT_LOGO, cx - 448, 92 - up / 2, 0f, 0f, 896, 154, 1024, 176, 1024, 256);
			String s = "VANTA CLIENT";
			float x = cx - 170;
			for (int i = 0; i < s.length(); i++) {
				text(g, s.substring(i, i + 1), x, 300 - up / 2, 21, light(), true);
				x += width(s.substring(i, i + 1), 21, true) + 9;
			}
		};
		int x = cx - 280, y = 372 - up / 2;
		add(x, y, 560, 64, "Singleplayer", primary(null, "Singleplayer", 21, 12), this::single);
		online(add(x, y + 77, 560, 64, "Multiplayer", glass(null, "Multiplayer", 21, 12), this::multi));
		add(x, y + 154, 560, 64, "Mods", glass(null, "Mods", 21, 12), this::mods);
		add(x, y + 231, 273, 64, "Options", glass(null, "Options", 21, 12), this::options);
		add(x + 287, y + 231, 273, 64, "Quit game", glass(null, "Quit game", 21, 12), this::quit);
		ServerData last = lastServer();
		if (last != null && up == 0) lastCard(last, x, y + 322, 560);
		String[][] l = {{"vanta", "Vanta"}, {"shirt", "Wardrobe"}, {"users", "Friends"}, {"image", "Screenshots"}, {"face", "Account"}, {"palette", "Resource packs"}, {"person-standing", "Accessibility"}};
		Runnable[] r = {this::vanta, this::wardrobe, this::friends, this::photos, this::account, this::packs, this::access};
		int step = 98, sx = cx - (l.length * step) / 2;
		for (int i = 0; i < l.length; i++) {
			String ic = l[i][0], n = l[i][1], short_ = n.equals("Resource packs") ? "Packs" : n; // there is room for one word
			add(sx + i * step + 17, H - 176, 64, 94, n, (g, xx, yy, w, h, hv) -> {
				round(g, xx, yy, 64, 64, 16, Ui.mix(0xC40A0C15, 0xE81C2033, hv));
				ring(g, xx, yy, 64, 64, 16, Ui.mix(0x26FFFFFF, Ui.alpha(Ui.accent(), 0xD0), hv));
				if (ic.equals("face")) face(g, xx + 12, yy + 12, 40);
				else icon(g, ic, xx + 32, yy + 32, 28, Ui.mix(0xFFE4E6F0, light(), hv));
				centre(g, short_, xx + 32, yy + 80, 14, Ui.mix(0xFFC4C8D8, 0xFFFFFFFF, hv), false);
			}, r[i]);
		}
		decor.add(g -> centre(g, version(), cx, H - 34, 14, 0xFF7C8196, false));
		int space = x - 40;
		if (space > 320) {
			int h = Math.min(up > 0 ? 480 : 580, Math.round(space / 0.75f)), pw = Math.round(h * 0.62f), px = Math.round(space * 0.5f) - pw / 2, py = 308 - up / 2 + (580 - h) / 2;
			player(px, py, h);
			decor.add(g -> nameTag(g, px + pw / 2f, py - h * TAG_GAP, 4, space - 60));
		}
	}

	// ---------------- E: side card ----------------
	private void side() {
		int x0 = 72, w0 = 456;
		back = g -> {
			sideways(g, 0, -top, Math.round(W * 0.6f), H + 2 * top + 2, 0xA005060C, 0x0005060C);
			spot(g, x0 - 90, 40, w0 + 180, H - 40, 0x8005060C);
			round(g, x0, 72, w0, H - 144, 28, 0xE80B0D16);
			ring(g, x0, 72, w0, H - 144, 28, 0x1CFFFFFF);
			logo(g, x0 + 40, 112, 46);
			word(g, false, x0 + 102, 135, 154, 0xFFFFFFFF);
			g.fill(x0 + 40, 492, x0 + w0 - 40, 493, 0x18FFFFFF);
		};
		String[][] l = {{"user", "Singleplayer"}, {"users", "Multiplayer"}, {"package", "Mods"}, {"settings", "Options"}};
		Runnable[] r = {this::single, this::multi, this::mods, this::options};
		for (int i = 0; i < l.length; i++) {
			String ic = l[i][0], n = l[i][1];
			boolean first = i == 0;
			Item it = add(x0 + 32, 196 + i * 70, w0 - 64, 64, n, (g, x, y, w, h, hv) -> {
				if (first) round(g, x, y, w, h, 16, Ui.mix(Ui.accent(), 0xFFFFFFFF, 0.14f * hv));
				else if (hv > 0.02f) round(g, x, y, w, h, 16, Ui.alpha(0xFFFFFFFF, Math.round(24 * hv)));
				int c = first ? onAccent() : 0xFFF0F1F7;
				icon(g, ic, x + 32, y + h / 2f, 24, first ? onAccent() : light());
				text(g, n, x + 62, y + h / 2f, 20, c, true);
				if (first || hv > 0.02f) icon(g, "chevron-right", x + w - 28 + 4 * hv, y + h / 2f, 20, first ? onAccent() : Ui.alpha(0xFFFFFFFF, Math.round(200 * hv)));
			}, r[i]);
			if (i == 1) online(it);
		}
		String[][] t = {{"vanta", "Vanta"}, {"shirt", "Wardrobe"}, {"users", "Friends"}, {"image", "Photos"}};
		Runnable[] tr = {this::vanta, this::wardrobe, this::friends, this::photos};
		for (int i = 0; i < 4; i++) {
			String ic = t[i][0], n = t[i][1];
			add(x0 + 32 + i * 100, 520, 92, 86, n, (g, x, y, w, h, hv) -> {
				round(g, x, y, w, h, 16, Ui.alpha(0xFFFFFFFF, Math.round(12 + 18 * hv)));
				if (hv > 0.02f) ring(g, x, y, w, h, 16, Ui.alpha(Ui.accent(), Math.round(200 * hv)));
				icon(g, ic, x + w / 2f, y + 32, 25, Ui.mix(light(), 0xFFFFFFFF, hv));
				centre(g, n, x + w / 2f, y + 64, 14, 0xFFC4C7D6, false);
			}, tr[i]);
		}
		ServerData last = lastServer();
		if (last != null && up == 0) lastCard(last, x0 + 32, 634, w0 - 64);
		// your account, and the small buttons, at the bottom of the card
		int ay = H - 172;
		String n = fitName(name(), 18, 170);
		add(x0 + 32, ay, 250, 68, "Switch account", (g, x, y, w, h, hv) -> {
			round(g, x, y, w, h, 16, Ui.alpha(0xFFFFFFFF, Math.round(12 + 18 * hv)));
			face(g, x + 12, y + 12, 44);
			name(g, n, x + 70, y + 26, 18, 0xFFFFFFFF);
			text(g, "Switch account", x + 70, y + 48, 14, 0xFFA0A4B8, false);
		}, this::account);
		String[][] s = {{"palette", "Resource packs"}, {"person-standing", "Accessibility"}, {"power", "Quit game"}};
		Runnable[] sr = {this::packs, this::access, this::quit};
		for (int i = 0; i < 3; i++) {
			String ic = s[i][0];
			boolean off = i == 2;
			tip(add(x0 + 290 + i * 45, ay + 12, 44, 44, s[i][1], (g, x, y, w, h, hv) -> {
				if (hv > 0.02f) round(g, x, y, w, h, 12, Ui.alpha(off ? 0xFFF87171 : 0xFFFFFFFF, Math.round(44 * hv)));
				icon(g, ic, x + 22, y + 22, 23, off ? 0xFFF08A8A : Ui.mix(0xFFA5A9BD, 0xFFFFFFFF, hv));
			}, sr[i]));
		}
		decor.add(g -> text(g, version(), W - 48 - width(version(), 14, false), H - 34, 14, 0xFF9A9FB4, false));
		int left = x0 + w0, space = W - left, h = Math.min(H - 280, Math.round(space / 0.8f));
		if (h > 300) player(left + space / 2 - Math.round(h * 0.31f), 150 - up / 2 + (H - 280 - h) / 2, h);
	}

	// ---------------- F: black and white ----------------
	private static final int INK = 0xF00D0E10;
	private void mono() {
		int cx = W / 2;
		back = g -> {
			// the world behind it is grey too (syncPanorama): dark, but still there, and black towards the top
			g.fill(0, -top, W + 2, H + top + 2, 0xB4060607);
			g.fillGradient(0, -top, W + 2, 420, 0xD0000000, 0x00000000);
			g.fillGradient(0, H - 300, W + 2, H + top + 2, 0x00000000, 0x90000000);
			spot(g, cx - 800, 100, 1600, 860, 0x66000000);
			word(g, true, cx - 316, 318 - up, 632, 0xFFFFFFFF);
		};
		Painter solid = (g, x, y, w, h, hv) -> {
			g.fill(x, y, x + w, y + h, Ui.mix(0xFFFFFFFF, 0xFFD5D5D5, hv));
			spaced(g, "SINGLEPLAYER", x + w / 2f, y + h / 2f, 17, 0xFF000000);
		};
		Painter line = (g, x, y, w, h, hv) -> {
			g.fill(x, y, x + w, y + h, Ui.mix(INK, 0xFFFFFFFF, hv));
			Ui.pixelOutline(g, x, y, w, h, 0, 0x2EFFFFFF);
			spaced(g, "MULTIPLAYER", x + w / 2f, y + h / 2f, 17, Ui.mix(0xFFFFFFFF, 0xFF000000, hv));
		};
		add(cx - 402, 512 - up, 393, 70, "Singleplayer", solid, this::single);
		online(add(cx + 9, 512 - up, 393, 70, "Multiplayer", line, this::multi));
		String[] n = {"Mods", "Wardrobe", "Friends", "Screenshots", "Options", "Quit"};
		Runnable[] r = {this::mods, this::wardrobe, this::friends, this::photos, this::options, this::quit};
		float all = 0;
		for (String s : n) all += width(s, 18, false) + 52;
		int gap = Math.max(6, Math.round((804 - all) / (n.length - 1))); // as wide as the two buttons above
		int x = Math.round(cx - (all + gap * (n.length - 1)) / 2);
		for (int i = 0; i < n.length; i++) {
			String s = n[i];
			int w = Math.round(width(s, 18, false)) + 52;
			add(x, 600 - up, w, 56, s, (g, xx, yy, ww, hh, hv) -> {
				g.fill(xx, yy, xx + ww, yy + hh, Ui.mix(INK, 0xFF26272A, hv));
				Ui.pixelOutline(g, xx, yy, ww, hh, 0, Ui.mix(0x1EFFFFFF, 0x70FFFFFF, hv));
				text(g, s, xx + 26, yy + hh / 2f, 18, Ui.mix(0xFFD6D6D8, 0xFFFFFFFF, hv), false);
			}, r[i]);
			x += w + gap;
		}
		ServerData last = lastServer();
		if (last != null) {
			String s = "Rejoin " + fit(last.name, 17, false, 420);
			int w = Math.round(width(s, 17, false)) + 60;
			add(cx - w / 2, 684 - up, w, 48, s, (g, xx, yy, ww, hh, hv) -> {
				icon(g, "play", xx + 20, yy + 24, 17, Ui.mix(0xFF9A9A9C, 0xFFFFFFFF, hv));
				text(g, s, xx + 40, yy + 24, 17, Ui.mix(0xFFB4B4B6, 0xFFFFFFFF, hv), false);
			}, () -> join(last));
		}
		add(48, 48, 180, 44, "Vanta menu", (g, xx, yy, w, h, hv) -> {
			icon(g, "vanta", xx + 18, yy + 22, 21, Ui.mix(0xFFC8C8C8, 0xFFFFFFFF, hv));
			text(g, "Vanta menu", xx + 40, yy + 22, 17, Ui.mix(0xFFC8C8C8, 0xFFFFFFFF, hv), false);
		}, this::vanta);
		String me = fitName(name(), 18, 260);
		int mw = Math.round(nameWidth(me, 18)) + 66;
		tip(add(W - 48 - mw, 44, mw, 52, "Switch account", (g, xx, yy, w, h, hv) -> {
			face(g, xx + 4, yy + 6, 40);
			name(g, me, xx + 58, yy + 26, 18, Ui.mix(0xFFD8D8D8, 0xFFFFFFFF, hv));
		}, this::account));
		corner(60, H - 60);
	}

	private static void spaced(GuiGraphics g, String s, float cx, float cy, float size, int c) {
		float gap = size * 0.14f, w = -gap;
		for (int i = 0; i < s.length(); i++) w += width(s.substring(i, i + 1), size, true) + gap;
		float x = cx - w / 2;
		for (int i = 0; i < s.length(); i++) {
			String l = s.substring(i, i + 1);
			text(g, l, x, cy, size, c, true);
			x += width(l, size, true) + gap;
		}
	}

	// ---------------- G: bottom bar ----------------
	private void bar() {
		int x0 = 72, w0 = W - 144, y0 = H - 224;
		back = g -> {
			g.fillGradient(0, -top, W + 2, 300, 0xA005060C, 0x0005060C);
			g.fillGradient(0, H - 520, W + 2, H + top + 2, 0x0005060C, 0xE605060C);
			logo(g, x0, 58, 54);
			word(g, false, x0 + 72, 85, 176, 0xFFFFFFFF);
			round(g, x0, y0, w0, 148, 20, 0xE00B0D16);
			ring(g, x0, y0, w0, 148, 20, 0x1FFFFFFF);
		};
		String[][] l = {{"user", "Singleplayer"}, {"server", "Multiplayer"}, {"users", "Friends"}, {"package", "Mods"}, {"settings", "Options"}, {"power", "Quit"}};
		Runnable[] r = {this::single, this::multi, this::friends, this::mods, this::options, this::quit};
		int cell = w0 / l.length;
		for (int i = 0; i < l.length; i++) {
			String ic = l[i][0], n = l[i][1];
			boolean first = i == 0, line = i > 0;
			int w = i == l.length - 1 ? w0 - cell * i : cell;
			Item it = add(x0 + i * cell, y0, w, 148, n, (g, x, y, ww, hh, hv) -> {
				float on = first && !barHovered(y0) ? 1 : hv;
				if (on > 0.02f) {
					g.fillGradient(x + 2, y + 2, x + ww - 1, y + hh - 10, Ui.alpha(Ui.accent(), Math.round(0x70 * on)), Ui.alpha(Ui.accent(), Math.round(0x10 * on)));
					g.fill(x + 12, y, x + ww - 12, y + 4, Ui.alpha(Ui.accent(), Math.round(255 * on)));
				}
				if (line) g.fill(x, y + 22, x + 1, y + hh - 22, 0x14FFFFFF);
				icon(g, ic, x + 44, y + 42, 27, Ui.mix(0xFFB9BDCF, 0xFFFFFFFF, on));
				text(g, n, x + 30, y + 106, 23, Ui.mix(0xFFD8DAE6, 0xFFFFFFFF, on), true);
			}, r[i]);
			if (i == 1) online(it);
		}
		String[][] t = {{"vanta", "Vanta menu"}, {"shirt", "Wardrobe"}, {"image", "Screenshots"}};
		Runnable[] tr = {this::vanta, this::wardrobe, this::photos};
		for (int i = 0; i < 3; i++) {
			String ic = t[i][0];
			tip(add(x0 + i * 68, y0 - 80, 58, 58, t[i][1], (g, x, y, w, h, hv) -> {
				round(g, x, y, w, h, 16, Ui.mix(0xCC0B0D16, 0xE81C2033, hv));
				ring(g, x, y, w, h, 16, Ui.mix(0x24FFFFFF, Ui.alpha(Ui.accent(), 0xD0), hv));
				icon(g, ic, x + 29, y + 29, 24, Ui.mix(0xFFE0E3F0, light(), hv));
			}, tr[i]));
		}
		ServerData last = lastServer();
		if (last != null) lastCard(last, x0 + w0 - 430, y0 - 106, 430);
		int ph = H - 435;
		player(W / 2 - Math.round(ph * 0.31f), 136 - up / 3, ph);
		accountChip(W - 72, 56);
		corner(x0 + 10, H - 38);
	}

	private boolean barHovered(int y) {
		for (AbstractWidget w : widgets) if (w instanceof Item i && i.y == y && i.isHoveredOrFocused()) return true;
		return false;
	}

	// ---------------- drawing the screen ----------------
	private Consumer<GuiGraphics> back = g -> {};

	/** Everything on top of the panorama. */
	public void draw(GuiGraphics g, int mx, int my, float delta) {
		begin(g);
		back.accept(g);
		if (playerShadow != null) {
			// a shadow under feet that no longer stand on it looks wrong, so it fades while the player is turned
			int a = Math.round(0xD0 * avatar.standing());
			if (a > 2) spot(g, playerShadow[0], playerShadow[1], playerShadow[2], playerShadow[3], a << 24);
		}
		for (Consumer<GuiGraphics> d : decor) d.accept(g);
		g.pose().popMatrix();
		for (AbstractWidget w : widgets) w.render(g, mx, my, delta);
	}
}
