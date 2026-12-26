package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * Screenshots of this game folder: a grid grouped by day, and a large viewer with copy, open,
 * folder and delete (to the Recycle Bin). Thumbnails are small copies loaded only for what is
 * on screen, one at a time in the background, and freed when the screen closes.
 */
public final class ScreenshotsScreen extends Screen {
	private record Shot(Path file, long time) {}
	private record Thumb(Identifier id, int w, int h) {}
	private record Item(String header, int first, int count) {} // a day: header + its shots

	private static final int THUMB_W = 384;
	private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);
	private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH);

	private final Screen parent;
	private final List<Shot> shots = new ArrayList<>();
	private final List<Item> groups = new ArrayList<>();
	private final Map<Path, Thumb> thumbs = new HashMap<>();
	private final Map<Path, Boolean> pending = new HashMap<>();
	private ExecutorService loader;

	private static ExecutorService newLoader() {
		return Executors.newSingleThreadExecutor(r -> {
			Thread t = new Thread(r, "Vanta screenshots");
			t.setDaemon(true);
			t.setPriority(Thread.MIN_PRIORITY);
			return t;
		});
	}

	private int cols = 3;
	private double scroll;
	private int contentH;
	private int px, py, pw, ph, gx, gy, gw, gh;

	// viewer
	private int open = -1;
	private Identifier full;
	private int fullW, fullH;
	private Path fullFor;
	private String status = "";
	private long statusUntil;

	public ScreenshotsScreen(Screen parent) {
		super(Component.literal("Screenshots"));
		this.parent = parent;
		scan();
	}

	private Path dir() {
		return net.minecraft.client.Minecraft.getInstance().gameDirectory.toPath().resolve("screenshots");
	}

	private void scan() {
		shots.clear();
		Path d = dir();
		if (Files.isDirectory(d)) {
			try (Stream<Path> s = Files.list(d)) {
				s.filter(p -> {
					String n = p.getFileName().toString().toLowerCase(Locale.ROOT);
					return n.endsWith(".png") || n.endsWith(".jpg") || n.endsWith(".jpeg");
				}).forEach(p -> {
					try {
						shots.add(new Shot(p, Files.getLastModifiedTime(p).toMillis()));
					} catch (Exception ignored) {
					}
				});
			} catch (Exception ignored) {
			}
		}
		shots.sort((a, b) -> Long.compare(b.time(), a.time()));
		groups.clear();
		LocalDate today = LocalDate.now();
		String last = null;
		int start = 0;
		for (int i = 0; i <= shots.size(); i++) {
			String h = i < shots.size() ? dayName(shots.get(i).time(), today) : null;
			if (i == shots.size() || !h.equals(last)) {
				if (last != null) groups.add(new Item(last, start, i - start));
				last = h;
				start = i;
			}
		}
	}

	private static String dayName(long millis, LocalDate today) {
		LocalDate d = Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()).toLocalDate();
		if (d.equals(today)) return "Today";
		if (d.equals(today.minusDays(1))) return "Yesterday";
		if (d.isAfter(today.minusDays(7))) return "This week";
		return d.format(MONTH);
	}

	@Override
	protected void init() {
		if (loader == null || loader.isShutdown()) loader = newLoader();
		pw = Math.min(width - 24, 640);
		ph = height - 24;
		px = (width - pw) / 2;
		py = 12;
		gx = px + 12;
		gy = py + Frame.HEAD + 8;
		gw = pw - 24;
		gh = ph - Frame.HEAD - 16;
	}

	// ---------------- thumbnails ----------------
	private Thumb thumb(Path p) {
		Thumb t = thumbs.get(p);
		if (t != null || pending.containsKey(p)) return t;
		pending.put(p, true);
		loader.execute(() -> {
			NativeImage img = readSmall(p, THUMB_W);
			minecraft.execute(() -> {
				pending.remove(p);
				if (img == null) return;
				if (minecraft.screen != this) { img.close(); return; }
				Identifier id = Identifier.fromNamespaceAndPath("vanta", "shots/" + Integer.toHexString(p.toString().hashCode()) + "_" + thumbs.size());
				minecraft.getTextureManager().register(id, new DynamicTexture(() -> "vanta screenshot thumb", img));
				thumbs.put(p, new Thumb(id, img.getWidth(), img.getHeight()));
			});
		});
		return null;
	}

	/** Reads an image at roughly maxW wide by skipping pixels while decoding (never the whole picture in memory). */
	private static NativeImage readSmall(Path p, int maxW) {
		try (ImageInputStream in = ImageIO.createImageInputStream(p.toFile())) {
			Iterator<ImageReader> it = ImageIO.getImageReaders(in);
			if (!it.hasNext()) return null;
			ImageReader r = it.next();
			try {
				r.setInput(in, true, true);
				int w = r.getWidth(0);
				// decode at about twice the size, then average 2x2 blocks: smooth, never the full picture in memory
				int step = Math.max(1, w / (maxW * 2));
				ImageReadParam param = r.getDefaultReadParam();
				param.setSourceSubsampling(step, step, 0, 0);
				BufferedImage b = r.read(0, param);
				int f = b.getWidth() > maxW ? 2 : 1;
				int ow = b.getWidth() / f, oh = b.getHeight() / f;
				NativeImage out = new NativeImage(ow, oh, true);
				for (int y = 0; y < oh; y++)
					for (int x = 0; x < ow; x++) {
						int rr = 0, gg = 0, bb = 0;
						for (int dy = 0; dy < f; dy++)
							for (int dx = 0; dx < f; dx++) {
								int c = b.getRGB(x * f + dx, y * f + dy);
								rr += (c >> 16) & 255;
								gg += (c >> 8) & 255;
								bb += c & 255;
							}
						int n = f * f;
						out.setPixel(x, y, 0xFF000000 | (rr / n) << 16 | (gg / n) << 8 | (bb / n));
					}
				return out;
			} finally {
				r.dispose();
			}
		} catch (Throwable e) {
			return null;
		}
	}

	private void loadFull(Path p) {
		if (p.equals(fullFor)) return;
		fullFor = p;
		loader.execute(() -> {
			NativeImage img = null;
			try (InputStream in = Files.newInputStream(p)) {
				String n = p.getFileName().toString().toLowerCase(Locale.ROOT);
				img = n.endsWith(".png") ? NativeImage.read(in) : readSmall(p, 3840);
			} catch (Exception ignored) {
			}
			NativeImage done = img;
			minecraft.execute(() -> {
				if (done == null) return;
				if (!p.equals(fullFor) || minecraft.screen != this) { done.close(); return; }
				Identifier id = Identifier.fromNamespaceAndPath("vanta", "shots/full");
				minecraft.getTextureManager().register(id, new DynamicTexture(() -> "vanta screenshot", done)); // replaces (and frees) the last one
				full = id;
				fullW = done.getWidth();
				fullH = done.getHeight();
			});
		});
	}

	// ---------------- layout ----------------
	private int cellW() { return (gw - 6 - (cols - 1) * 6) / cols; }
	private int cellH() { return cellW() * 9 / 16; }

	/** Calls back for every visible cell: shot index, x, y. Returns the content height. */
	private int layout(CellVisitor v) {
		int y = gy - (int) scroll;
		int cw = cellW(), ch = cellH();
		for (Item g : groups) {
			if (v != null) v.header(g.header(), gx, y);
			y += 16;
			for (int k = 0; k < g.count(); k++) {
				int col = k % cols, row = k / cols;
				int cx = gx + col * (cw + 6), cy = y + row * (ch + 6);
				if (v != null && cy + ch > gy && cy < gy + gh) v.cell(g.first() + k, cx, cy, cw, ch);
			}
			y += ((g.count() + cols - 1) / cols) * (ch + 6) + 6;
		}
		return y + (int) scroll - gy;
	}

	private interface CellVisitor {
		void header(String text, int x, int y);
		void cell(int index, int x, int y, int w, int h);
	}

	// ---------------- drawing ----------------
	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		if (minecraft.level == null) super.renderBackground(g, mx, my, d);
		else renderBlurredBackground(g);
		g.fill(0, 0, width, height, 0x99050507);
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		super.render(g, mx, my, delta);
		if (open >= 0) { renderViewer(g, mx, my); return; }
		Frame.draw(g, px, py, pw, ph, "image", "Screenshots", shots.size() + (shots.size() == 1 ? " picture" : " pictures"), mx, my);
		// header buttons: folder, bigger, smaller
		int right = px + pw - 34;
		right = Frame.headerButton(g, right, py, "folder", "Folder", false, mx, my) - 4;
		zoomButton(g, right - 20, "plus", mx, my);
		zoomButton(g, right - 44, "circle", mx, my);

		contentH = layout(null);
		scroll = Math.max(0, Math.min(scroll, Math.max(0, contentH - gh)));
		g.enableScissor(gx, gy, gx + gw, gy + gh);
		if (shots.isEmpty()) {
			Ui.wrap(g, "No screenshots yet. Press F2 in game to take one.", gx + 4, gy + 8, gw - 8, Ui.MUTED);
		}
		layout(new CellVisitor() {
			@Override public void header(String text, int x, int y) {
				if (y > gy - 14 && y < gy + gh) Ui.textBold(g, text, x + 2, y + 3, Ui.TEXT_2);
			}

			@Override public void cell(int i, int x, int y, int w, int h) {
				Shot s = shots.get(i);
				boolean hv = open < 0 && Ui.inside(mx, my, x, y, w, h) && my >= gy && my < gy + gh;
				Ui.round(g, x, y, w, h, 6, 0xFF15151A);
				Thumb t = thumb(s.file());
				if (t != null) drawFit(g, t.id(), t.w(), t.h(), x + 2, y + 2, w - 4, h - 4, true);
				Ui.outline(g, x, y, w, h, 6, hv ? Ui.alpha(Ui.accent(), 0xE0) : 0xFF24242C);
			}
		});
		g.disableScissor();
		if (contentH > gh) {
			int bh = Math.max(20, gh * gh / contentH);
			int by = gy + (int) ((gh - bh) * (scroll / Math.max(1, contentH - gh)));
			Ui.round(g, gx + gw - 3, by, 3, bh, 1, 0x55FFFFFF);
		}
	}

	private void zoomButton(GuiGraphics g, int x, String icon, int mx, int my) {
		boolean hv = Ui.inside(mx, my, x, py + 8, 18, 18);
		Ui.round(g, x, py + 8, 18, 18, 5, hv ? 0x22FFFFFF : 0x10FFFFFF);
		if (icon.equals("plus")) Ui.icon(g, "plus", x + 4, py + 12, 10, Ui.TEXT_2);
		else Ui.rect(g, x + 5, py + 16, 8, 2, Ui.TEXT_2); // minus
	}

	/** Draws a texture fitted (cover = crop to fill) inside a box. */
	private static void drawFit(GuiGraphics g, Identifier id, int tw, int th, int x, int y, int w, int h, boolean cover) {
		float sc = cover ? Math.max((float) w / tw, (float) h / th) : Math.min((float) w / tw, (float) h / th);
		int dw = Math.round(tw * sc), dh = Math.round(th * sc);
		if (cover) {
			// source rectangle that fills the box
			float u = (dw - w) / 2f / sc, v = (dh - h) / 2f / sc;
			g.blit(RenderPipelines.GUI_TEXTURED, id, x, y, u, v, w, h, Math.round(w / sc), Math.round(h / sc), tw, th);
		} else {
			g.blit(RenderPipelines.GUI_TEXTURED, id, x + (w - dw) / 2, y + (h - dh) / 2, 0f, 0f, dw, dh, tw, th, tw, th);
		}
	}

	private static final String[] VIEW_BUTTONS = {"Copy", "Open", "Folder", "Delete"};
	private static final String[] VIEW_ICONS = {"image", "eye", "folder", "trash"};

	private int viewButtonsX() {
		int w = 0;
		for (String b : VIEW_BUTTONS) w += Ui.width(b) + 30;
		return (width - w) / 2;
	}

	private void renderViewer(GuiGraphics g, int mx, int my) {
		g.fill(0, 0, width, height, 0xE0050507);
		Shot s = shots.get(open);
		loadFull(s.file());
		int top = 30, bottom = height - 38;
		Thumb t = thumbs.get(s.file());
		if (full != null && s.file().equals(fullFor)) drawFit(g, full, fullW, fullH, 40, top, width - 80, bottom - top, false);
		else if (t != null) drawFit(g, t.id(), t.w(), t.h(), 40, top, width - 80, bottom - top, false);
		// title
		String name = s.file().getFileName().toString();
		String when = Instant.ofEpochMilli(s.time()).atZone(ZoneId.systemDefault()).format(WHEN);
		Ui.textBold(g, Ui.clip(name, width / 2), 14, 11, Ui.TEXT);
		Ui.text(g, when + "  ·  " + (open + 1) + " of " + shots.size(), 14 + Ui.widthBold(Ui.clip(name, width / 2)) + 10, 11, Ui.MUTED);
		boolean hx = Ui.inside(mx, my, width - 28, 6, 20, 20);
		if (hx) Ui.round(g, width - 28, 6, 20, 20, 5, 0x22FFFFFF);
		Ui.icon(g, "x", width - 24, 10, 12, hx ? Ui.TEXT : Ui.MUTED);
		// arrows
		arrow(g, 10, height / 2 - 12, "chevron-left", open > 0, mx, my);
		arrow(g, width - 30, height / 2 - 12, "chevron-right", open < shots.size() - 1, mx, my);
		// actions
		int x = viewButtonsX(), y = height - 30;
		for (int i = 0; i < VIEW_BUTTONS.length; i++) {
			int w = Ui.width(VIEW_BUTTONS[i]) + 26;
			boolean hv = Ui.inside(mx, my, x, y, w, 20);
			Ui.iconButton(g, x, y, w, 20, VIEW_ICONS[i], VIEW_BUTTONS[i], false, hv);
			x += w + 4;
		}
		if (!status.isEmpty() && System.currentTimeMillis() < statusUntil) {
			Ui.text(g, status, (width - Ui.width(status)) / 2, y - 14, Ui.TEXT_2);
		}
	}

	private void arrow(GuiGraphics g, int x, int y, String icon, boolean enabled, int mx, int my) {
		if (!enabled) return;
		boolean hv = Ui.inside(mx, my, x, y, 20, 24);
		Ui.round(g, x, y, 20, 24, 6, hv ? 0x33FFFFFF : 0x18FFFFFF);
		Ui.icon(g, icon, x + 4, y + 6, 12, Ui.TEXT);
	}

	// ---------------- input ----------------
	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		double mx = ev.x(), my = ev.y();
		if (open >= 0) {
			if (Ui.inside(mx, my, width - 28, 6, 20, 20)) { open = -1; return true; }
			if (open > 0 && Ui.inside(mx, my, 10, height / 2 - 12, 20, 24)) { open--; return true; }
			if (open < shots.size() - 1 && Ui.inside(mx, my, width - 30, height / 2 - 12, 20, 24)) { open++; return true; }
			int x = viewButtonsX(), y = height - 30;
			for (int i = 0; i < VIEW_BUTTONS.length; i++) {
				int w = Ui.width(VIEW_BUTTONS[i]) + 26;
				if (Ui.inside(mx, my, x, y, w, 20)) { action(i); return true; }
				x += w + 4;
			}
			return true;
		}
		if (Frame.closeHit(mx, my, px, py, pw)) { onClose(); return true; }
		int right = px + pw - 34;
		int fx = right - Frame.headerButtonWidth("Folder");
		if (Ui.inside(mx, my, fx, py + 8, Frame.headerButtonWidth("Folder"), 18)) { Ui.openFolder(dir()); return true; }
		if (Ui.inside(mx, my, fx - 4 - 20, py + 8, 18, 18)) { cols = Math.max(1, cols - 1); return true; }
		if (Ui.inside(mx, my, fx - 4 - 44, py + 8, 18, 18)) { cols = Math.min(6, cols + 1); return true; }
		if (!Ui.inside(mx, my, gx, gy, gw, gh)) return super.mouseClicked(ev, dbl);
		int[] hit = {-1};
		layout(new CellVisitor() {
			@Override public void header(String text, int x, int y) {}
			@Override public void cell(int i, int x, int y, int w, int h) { if (Ui.inside(mx, my, x, y, w, h)) hit[0] = i; }
		});
		if (hit[0] >= 0) open = hit[0];
		return true;
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		if (open >= 0) {
			if (sy > 0 && open > 0) open--;
			else if (sy < 0 && open < shots.size() - 1) open++;
			return true;
		}
		scroll -= sy * 30;
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent ev) {
		int k = Keys.of(ev);
		if (open >= 0) {
			if (k == 256) { open = -1; return true; } // Esc: back to the grid
			if (k == 263 && open > 0) { open--; return true; }
			if (k == 262 && open < shots.size() - 1) { open++; return true; }
			if (k == 261) { action(3); return true; }
		}
		if (k == 344) { onClose(); return true; }
		return super.keyPressed(ev);
	}

	private void action(int i) {
		Path p = shots.get(open).file();
		switch (i) {
			case 0 -> windows("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $i = [System.Drawing.Image]::FromFile($env:VANTA_FILE); [System.Windows.Forms.Clipboard]::SetImage($i); $i.Dispose()",
					p, "Copied to the clipboard.");
			case 1 -> Ui.openFolder(p);
			case 2 -> {
				Ui.minimizeGame();
				try {
					new ProcessBuilder("explorer.exe", "/select,", p.toAbsolutePath().toString()).start();
				} catch (java.io.IOException e) {
					flash("That didn't work.");
				}
			}
			case 3 -> minecraft.setScreen(new VantaConfirmScreen(this, "Delete screenshot?", p.getFileName() + " goes to the Recycle Bin.", () -> {
				windows("Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:VANTA_FILE, 'OnlyErrorDialogs', 'SendToRecycleBin')", p, null)
						.thenRun(() -> minecraft.execute(() -> {
							scan();
							if (open >= shots.size()) open = shots.size() - 1;
							fullFor = null;
							full = null;
							flash(Files.exists(p) ? "Could not delete it." : "Moved to the Recycle Bin.");
						}));
			}));
			default -> {}
		}
	}

	/** Runs a small PowerShell command with the file path passed in an environment variable (never pasted into the command). */
	private java.util.concurrent.CompletableFuture<Void> windows(String command, Path file, String done) {
		return java.util.concurrent.CompletableFuture.runAsync(() -> {
			try {
				ProcessBuilder pb = new ProcessBuilder("powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-Command", command);
				pb.environment().put("VANTA_FILE", file.toAbsolutePath().toString());
				Process pr = pb.redirectErrorStream(true).start();
				pr.getInputStream().readAllBytes();
				int code = pr.waitFor();
				if (done != null) minecraft.execute(() -> flash(code == 0 ? done : "That didn't work."));
			} catch (Exception e) {
				minecraft.execute(() -> flash("That didn't work."));
			}
		});
	}

	private void flash(String s) {
		status = s;
		statusUntil = System.currentTimeMillis() + 2500;
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public void removed() {
		// frees the pictures (they reload if you come back, e.g. after the delete question)
		pending.clear();
		fullFor = null;
		for (Thumb t : thumbs.values()) minecraft.getTextureManager().release(t.id());
		thumbs.clear();
		if (full != null) minecraft.getTextureManager().release(full);
		full = null;
		loader.shutdownNow();
	}

	/** Developer self-test: open the big viewer on a picture. */
	public void openForTest(int i) {
		if (i < shots.size()) open = i;
	}

	@Override public boolean isPauseScreen() { return true; }
}
