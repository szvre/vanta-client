package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.skin.Capes;
import com.vantaclient.skin.SkinStore;
import com.vantaclient.util.Heads;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Wardrobe: try on skins (saved in Vanta, or imported) and capes, then apply them. Skins and
 * capes are your account's official capes (everyone sees them).
 */
public final class WardrobeScreen extends Screen {
	private static final int ROW = 26;

	private final Screen parent;
	private boolean capesTab;
	// skins
	private List<SkinStore.Preset> presets = List.of();
	private int selected = -1; // -1 = your current skin
	private boolean slim;
	// capes: rows are "No cape", official capes, then Vanta capes
	private List<Capes.Official> official;
	private String officialError;
	private List<Capes.Local> local = List.of();
	private int capeSel = -2; // -2 = what you wear now
	private final Map<Path, Identifier> localTex = new HashMap<>();

	private int scroll;
	private String status = "";
	private int statusColor = Ui.MUTED;
	private boolean busy;
	private final Supplier<PlayerSkin> own = TitleLayout.ownSkin();

	private int px, py, pw, ph, listX, listY, listW, listH, previewW = 140;

	public WardrobeScreen(Screen parent) {
		super(Component.literal("Wardrobe"));
		this.parent = parent;
	}

	// ---------------- what the preview shows ----------------
	private PlayerSkin shownSkin() {
		PlayerSkin base = own.get();
		if (!capesTab && selected >= 0 && selected < presets.size()) {
			PlayerSkin s = SkinStore.preview(presets.get(selected), slim);
			if (s != null) base = new PlayerSkin(s.body(), base.cape(), base.elytra(), s.model(), base.secure());
		}
		if (capesTab && capeSel != -2) base = new PlayerSkin(base.body(), capeTexture(capeSel), base.elytra(), base.model(), base.secure());
		return base;
	}

	private int officialCount() { return official == null ? 0 : official.size(); }

	/** Row index → texture: -1 none, 0..n-1 official, then Vanta capes. */
	private ClientAsset.Texture capeTexture(int row) {
		if (row < 0) return null;
		if (row < officialCount()) {
			Identifier id = Heads.get(official.get(row).url());
			return id == null ? null : new ClientAsset.ResourceTexture(id, id);
		}
		int i = row - officialCount();
		if (i >= local.size()) return null;
		Identifier id = localTexture(local.get(i).file());
		return id == null ? null : new ClientAsset.ResourceTexture(id, id);
	}

	private Identifier localTexture(Path f) {
		return localTex.computeIfAbsent(f, p -> {
			try (InputStream in = Files.newInputStream(p)) {
				NativeImage img = NativeImage.read(in);
				Identifier id = Identifier.fromNamespaceAndPath("vanta", "cape/" + Integer.toHexString(p.toString().hashCode()));
				minecraft.getTextureManager().register(id, new DynamicTexture(() -> "vanta cape", img));
				return id;
			} catch (Exception e) {
				return null;
			}
		});
	}

	// ---------------- setup ----------------
	@Override
	protected void init() {
		presets = SkinStore.list();
		local = List.of(); // Vanta's own uploaded capes were removed: only official capes now
		pw = Math.min(500, width - 20);
		ph = Math.min(290, height - 20);
		px = (width - pw) / 2;
		py = (height - ph) / 2;
		int top = py + Frame.HEAD + 8;
		int mh = ph - Frame.HEAD - 62;
		int mw = (int) Math.min(previewW - 24, mh * 0.6f);
		addRenderableWidget(new AvatarWidget(px + (previewW - mw) / 2, top + 4, mw, mh, this::shownSkin));
		listX = px + previewW + 8;
		listY = top + 26;
		listW = pw - previewW - 20;
		listH = ph - (listY - py) - 40;
		if (official == null) loadOfficial();
	}

	/** The saved skins changed in the launcher: show the new list if the Wardrobe is open. */
	public static void presetsChanged() {
		Minecraft mc = Minecraft.getInstance();
		if (!(mc.screen instanceof WardrobeScreen w) || w.busy) return;
		String picked = w.selected >= 0 && w.selected < w.presets.size() ? w.presets.get(w.selected).id() : null;
		w.presets = SkinStore.list();
		w.selected = -1;
		for (int i = 0; i < w.presets.size(); i++) if (w.presets.get(i).id().equals(picked)) w.selected = i;
	}

	private void loadOfficial() {
		Capes.official().thenAccept(l -> minecraft.execute(() -> official = l)).exceptionally(t -> {
			minecraft.execute(() -> { official = List.of(); officialError = com.vantaclient.online.Bridge.error(t); });
			return null;
		});
	}

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (minecraft.level == null) super.renderBackground(g, mx, my, d);
		else renderBlurredBackground(g);
		g.fill(0, 0, width, height, 0x88050507);
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		Frame.draw(g, px, py, pw, ph, "shirt", "Wardrobe", minecraft.getUser().getName(), mx, my);
		Ui.round(g, px + 10, py + Frame.HEAD + 8, previewW - 12, ph - Frame.HEAD - 18, 8, 0xFF111115);
		super.render(g, mx, my, delta);
		String hint = "Drag to turn";
		Ui.text(g, hint, px + 4 + (previewW - Ui.width(hint)) / 2, py + ph - 48, Ui.MUTED);

		// skin model toggle (skins tab, a saved skin picked)
		int my0 = py + ph - 32;
		if (!capesTab && selected >= 0) {
			seg(g, mx, my, px + 16, my0, 52, "Classic", !slim);
			seg(g, mx, my, px + 72, my0, 52, "Slim", slim);
		}

		// tabs
		int tx = listX, ty = py + Frame.HEAD + 8;
		tx = tab(g, mx, my, tx, ty, "Skins", !capesTab);
		tab(g, mx, my, tx + 4, ty, "Capes", capesTab);

		// list
		Ui.round(g, listX, listY, listW, listH, 8, 0xFF111115);
		int rows = capesTab ? 1 + officialCount() + local.size() : presets.size() + 1;
		scroll = Math.max(0, Math.min(scroll, Math.max(0, rows * ROW - listH)));
		g.enableScissor(listX, listY, listX + listW, listY + listH);
		if (capesTab) renderCapes(g, mx, my);
		else renderSkins(g, mx, my);
		g.disableScissor();

		// actions
		int by = py + ph - 32;
		if (!capesTab) {
			boolean ih = Ui.inside(mx, my, listX, by, 86, 22);
			Ui.iconButton(g, listX, by, 86, 22, "upload", "Import…", false, ih);
		}
		String applyLabel = capesTab ? (capeSel == -2 ? "Wearing" : "Wear cape") : "Apply skin";
		boolean canApply = !busy && (capesTab ? capeSel != -2 : selected >= 0);
		int aw = Ui.width(applyLabel) + 34;
		boolean ah = canApply && Ui.inside(mx, my, listX + listW - aw, by, aw, 22);
		Ui.iconButton(g, listX + listW - aw, by, aw, 22, "check", applyLabel, canApply, ah);
		if (!status.isEmpty()) {
			String s = Ui.clip(status, listW - aw - 100);
			Ui.text(g, s, listX + 94, by + 7, statusColor);
		}
	}

	private int tab(GuiGraphics g, int mx, int my, int x, int y, String label, boolean on) {
		int w = Ui.width(label) + 20;
		boolean h = Ui.inside(mx, my, x, y, w, 20);
		Ui.round(g, x, y, w, 20, 6, on ? Ui.alpha(Ui.accent(), 0x30) : h ? 0x14FFFFFF : 0x00000000);
		Ui.text(g, label, x + 10, y + 6, on ? Ui.TEXT : Ui.TEXT_2);
		return x + w;
	}

	private void seg(GuiGraphics g, int mx, int my, int x, int y, int w, String label, boolean on) {
		boolean h = Ui.inside(mx, my, x, y, w, 20);
		Ui.round(g, x, y, w, 20, 6, on ? Ui.alpha(Ui.accent(), 0x40) : h ? 0xFF22222A : 0xFF18181E);
		Ui.text(g, label, x + (w - Ui.width(label)) / 2, y + 6, on ? Ui.TEXT : Ui.TEXT_2);
	}

	private void row(GuiGraphics g, int mx, int my, int i, boolean sel, String title, String sub, int subColor) {
		int ry = listY + i * ROW - scroll;
		boolean hv = Ui.inside(mx, my, listX, ry, listW, ROW) && my >= listY && my < listY + listH;
		if (sel) Ui.round(g, listX + 3, ry + 2, listW - 6, ROW - 4, 6, Ui.alpha(Ui.accent(), 0x30));
		else if (hv) Ui.round(g, listX + 3, ry + 2, listW - 6, ROW - 4, 6, 0x14FFFFFF);
		Ui.text(g, Ui.clip(title, listW - 140), listX + 32, ry + 9, sel ? Ui.TEXT : Ui.TEXT_2);
		if (sub != null) Ui.text(g, sub, listX + listW - 10 - Ui.width(sub), ry + 9, subColor);
	}

	private void renderSkins(GuiGraphics g, int mx, int my) {
		for (int i = -1; i < presets.size(); i++) {
			int ry = listY + (i + 1) * ROW - scroll;
			if (ry + ROW < listY || ry > listY + listH) continue;
			PlayerSkin s = i < 0 ? own.get() : SkinStore.preview(presets.get(i), presets.get(i).slim());
			boolean showDel = i >= 0 && (i == selected || (Ui.inside(mx, my, listX, ry, listW, ROW) && my >= listY && my < listY + listH));
			row(g, mx, my, i + 1, i == selected, i < 0 ? "Your current skin" : presets.get(i).name(), i < 0 ? "on your account" : showDel ? null : presets.get(i).slim() ? "slim" : "classic", Ui.MUTED);
			if (s != null) PlayerFaceRenderer.draw(g, s, listX + 9, ry + 5, 16);
			// delete button on saved skins (on hover or when picked)
			if (i >= 0 && (i == selected || (Ui.inside(mx, my, listX, ry, listW, ROW) && my >= listY && my < listY + listH))) {
				int dx = listX + listW - 26;
				boolean dh = Ui.inside(mx, my, dx, ry + 4, 18, 18);
				Ui.round(g, dx, ry + 4, 18, 18, 5, dh ? 0x55E5484D : 0x22FFFFFF);
				Ui.icon(g, "trash", dx + 4, ry + 8, 10, dh ? 0xFFFFFFFF : Ui.TEXT_2);
			}
		}
		if (presets.isEmpty()) {
			String hint = SkinStore.sharedWithLauncher() ? "No saved skins yet. Import a PNG, or add some in the Vanta launcher." : "Import a skin PNG to try it on.";
			Ui.wrap(g, hint, listX + 10, listY + ROW + 8, listW - 20, Ui.MUTED);
		}
	}

	private void renderCapes(GuiGraphics g, int mx, int my) {
		int i = 0;
		boolean wearingNone = official != null && official.stream().noneMatch(Capes.Official::active);
		row(g, mx, my, i++, capeSel == -1, "No cape", wearingNone ? "wearing" : null, Ui.OK);
		Ui.icon(g, "x", listX + 12, listY + 8 - scroll, 10, Ui.MUTED);
		if (official == null) {
			Ui.text(g, "Loading your capes…", listX + 32, listY + ROW + 9 - scroll, Ui.MUTED);
		}
		for (int k = 0; k < officialCount(); k++, i++) {
			Capes.Official c = official.get(k);
			row(g, mx, my, i, capeSel == k, c.alias(), c.active() ? "wearing" : "official", c.active() ? Ui.OK : Ui.MUTED);
			drawCapeIcon(g, Heads.get(c.url()), listX + 10, listY + i * ROW + 4 - scroll);
		}
		for (int k = 0; k < local.size(); k++, i++) {
			Capes.Local c = local.get(k);
			row(g, mx, my, i, capeSel == officialCount() + k, c.name(), "only you see it", Ui.MUTED);
			drawCapeIcon(g, localTexture(c.file()), listX + 10, listY + i * ROW + 4 - scroll);
		}
		if (official != null && official.isEmpty() && local.isEmpty()) {
			String msg = officialError != null ? officialError : "Your account has no capes. Capes come from Minecraft events and Minecraft Live.";
			Ui.wrap(g, msg, listX + 10, listY + ROW + 8 - scroll, listW - 20, Ui.MUTED);
		}
	}

	/** The cape's outer face (10x16 at 1,1 on a 64x32 texture). */
	private static void drawCapeIcon(GuiGraphics g, Identifier tex, int x, int y) {
		if (tex == null) { Ui.round(g, x + 2, y, 11, 17, 2, 0xFF2A2A33); return; }
		g.blit(RenderPipelines.GUI_TEXTURED, tex, x + 2, y, 1f, 1f, 11, 17, 10, 16, 64, 32);
	}

	// ---------------- input ----------------
	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		if (Frame.closeHit(mx, my, px, py, pw)) { onClose(); return true; }
		if (super.mouseClicked(ev, dbl)) return true;
		int ty = py + Frame.HEAD + 8;
		int sw = Ui.width("Skins") + 20;
		if (Ui.inside(mx, my, listX, ty, sw, 20)) { capesTab = false; scroll = 0; status = ""; return true; }
		if (Ui.inside(mx, my, listX + sw + 4, ty, Ui.width("Capes") + 20, 20)) { capesTab = true; scroll = 0; status = ""; return true; }
		int my0 = py + ph - 32;
		if (!capesTab && selected >= 0) {
			if (Ui.inside(mx, my, px + 16, my0, 52, 20)) { slim = false; return true; }
			if (Ui.inside(mx, my, px + 72, my0, 52, 20)) { slim = true; return true; }
		}
		int by = py + ph - 32;
		if (!capesTab && Ui.inside(mx, my, listX, by, 86, 22)) { importFile(); return true; }
		String applyLabel = capesTab ? (capeSel == -2 ? "Wearing" : "Wear cape") : "Apply skin";
		int aw = Ui.width(applyLabel) + 34;
		if (Ui.inside(mx, my, listX + listW - aw, by, aw, 22)) { if (capesTab) wearCape(); else applySkin(); return true; }
		if (Ui.inside(mx, my, listX, listY, listW, listH)) {
			int i = (int) ((my - listY + scroll) / ROW);
			if (capesTab) {
				if (i == 0) capeSel = -1;
				else if (i - 1 < officialCount() + local.size()) capeSel = i - 1;
			} else {
				i -= 1;
				// the delete button on a saved skin
				int ry = listY + (i + 1) * ROW - scroll;
				if (i >= 0 && i < presets.size() && Ui.inside(mx, my, listX + listW - 26, ry + 4, 18, 18)) {
					SkinStore.Preset p = presets.get(i);
					minecraft.setScreen(new VantaConfirmScreen(this, "Delete \"" + p.name() + "\"?", "It is removed from your saved skins. The skin on your account doesn't change.", () -> {
						try {
							SkinStore.delete(p);
							presets = SkinStore.list();
							selected = -1;
							setStatus("Skin deleted.", Ui.OK);
						} catch (Exception e) {
							setStatus(e.getMessage(), Ui.BAD);
						}
					}));
					return true;
				}
				if (i >= -1 && i < presets.size()) {
					selected = i;
					if (i >= 0) slim = presets.get(i).slim();
				}
			}
			status = "";
			return true;
		}
		return false;
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		scroll -= (int) (sy * 16);
		return true;
	}

	/** Developer self-test: select a saved skin, or a cape row. */
	public void selectForTest(int i) {
		if (i < presets.size()) {
			selected = i;
			slim = presets.get(i).slim();
		}
	}

	public void showCapesForTest(int row) {
		capesTab = true;
		local = Capes.local();
		capeSel = row;
	}

	private void importFile() {
		boolean cape = capesTab;
		setStatus("Choose a file in the window that opened…", Ui.TEXT_2);
		Ui.minimizeGame();
		Thread t = new Thread(() -> {
			Path file = com.vantaclient.util.FilePicker.png(cape ? "Choose a cape (64x32 PNG)" : "Choose a Minecraft skin");
			Ui.restoreGame();
			if (file == null) { minecraft.execute(() -> setStatus("No file chosen.", Ui.MUTED)); return; }
			minecraft.execute(() -> {
				try {
					if (cape) {
						Capes.Local c = Capes.importFile(file);
						local = Capes.local();
						for (int k = 0; k < local.size(); k++) if (local.get(k).file().equals(c.file())) capeSel = officialCount() + k;
						setStatus("Imported. Press Wear cape (only you see Vanta capes).", Ui.TEXT_2);
					} else {
						SkinStore.Preset p = SkinStore.importFile(file, false);
						presets = SkinStore.list();
						for (int k = 0; k < presets.size(); k++) if (presets.get(k).id().equals(p.id())) selected = k;
						slim = false;
						setStatus("Imported. Pick Classic or Slim, then apply it.", Ui.TEXT_2);
					}
				} catch (Exception e) {
					setStatus(e.getMessage(), Ui.BAD);
				}
			});
		}, "Vanta file picker");
		t.setDaemon(true);
		t.start();
	}

	private void applySkin() {
		if (selected < 0 || busy) return;
		busy = true;
		setStatus("Saving your old skin, then uploading…", Ui.TEXT_2);
		SkinStore.apply(presets.get(selected), slim).thenAccept(err -> minecraft.execute(() -> {
			busy = false;
			presets = SkinStore.list();
			if (err == null) {
				selected = -1;
				setStatus("Skin changed. Your old skin is saved in the list.", Ui.OK);
			} else setStatus(err, Ui.BAD);
		}));
	}

	private void wearCape() {
		if (busy || capeSel == -2) return;
		int row = capeSel;
		if (row >= officialCount() || row < 0) { // "No cape"
			try {
				Capes.wearLocal(null); // also clears a cape left from older Vanta versions
			} catch (Exception ignored) {
			}
			if (officialCount() > 0) { // "No cape" also hides the official one
				busy = true;
				Capes.setOfficial(null).thenAccept(err -> minecraft.execute(() -> {
					busy = false;
					if (err == null) Capes.officialWorn(null);
					loadOfficial();
					setStatus(err == null ? "Cape off." : err, err == null ? Ui.OK : Ui.BAD);
				}));
			} else setStatus("Cape off.", Ui.OK);
			capeSel = -2;
			return;
		}
		busy = true;
		setStatus("Changing your cape…", Ui.TEXT_2);
		try {
			Capes.wearLocal(null); // an official cape replaces any Vanta cape
		} catch (Exception ignored) {
		}
		Capes.Official chosen = official.get(row);
		Capes.setOfficial(chosen.id()).thenAccept(err -> minecraft.execute(() -> {
			busy = false;
			if (err == null) {
				Capes.officialWorn(Heads.get(chosen.url()));
				capeSel = -2;
				setStatus("Cape changed. Everyone sees it after rejoining.", Ui.OK);
				loadOfficial();
			} else setStatus(err, Ui.BAD);
		}));
	}

	private void setStatus(String s, int color) {
		status = s == null ? "" : s;
		statusColor = color;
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

	@Override public boolean isPauseScreen() { return true; }

	static PlayerModelType model(boolean slim) { return slim ? PlayerModelType.SLIM : PlayerModelType.WIDE; }
}
