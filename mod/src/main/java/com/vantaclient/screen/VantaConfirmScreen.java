package com.vantaclient.screen;

import com.vantaclient.util.Keys;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/** A small Vanta-styled yes/cancel dialog. Returns to the parent screen either way. */
public final class VantaConfirmScreen extends Screen {
	private final Screen parent;
	private final String message;
	private final Runnable onYes;
	/** the confirm button: Delete for deletions, otherwise Reset */
	private final String yesLabel;
	private int bx, by, bw = 240, bh = 84;

	public VantaConfirmScreen(Screen parent, String title, String message, Runnable onYes) {
		super(Component.literal(title));
		this.parent = parent;
		this.message = message;
		this.onYes = onYes;
		this.yesLabel = title.startsWith("Delete") ? "Delete" : "Reset";
	}

	@Override
	protected void init() {
		bx = (width - bw) / 2;
		by = (height - bh) / 2;
	}

	@Override public boolean isPauseScreen() { return false; }

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float d) {
		g.fill(0, 0, width, height, 0xB0050507);
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float delta) {
		Ui.round(g, bx, by, bw, bh, 8, Ui.BG);
		Ui.outline(g, bx, by, bw, bh, 8, Ui.BORDER);
		Ui.text(g, getTitle().getString(), bx + 12, by + 12, Ui.TEXT, false);
		int ly = by + 28;
		ly = Ui.wrap(g, message, bx + 12, ly, bw - 24, Ui.MUTED);
		int y = by + bh - 26;
		Ui.button(g, bx + bw - 172, y, 76, 18, "Cancel", false, Ui.inside(mx, my, bx + bw - 172, y, 76, 18));
		Ui.button(g, bx + bw - 88, y, 76, 18, yesLabel, true, Ui.inside(mx, my, bx + bw - 88, y, 76, 18));
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
		int y = by + bh - 26;
		if (Ui.inside(ev.x(), ev.y(), bx + bw - 88, y, 76, 18)) {
			onYes.run();
			minecraft.setScreen(parent);
			return true;
		}
		if (Ui.inside(ev.x(), ev.y(), bx + bw - 172, y, 76, 18)) {
			minecraft.setScreen(parent);
			return true;
		}
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent ev) {
		if (Keys.of(ev) == 256) {
			minecraft.setScreen(parent);
			return true;
		}
		return super.keyPressed(ev);
	}
}
