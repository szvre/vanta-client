package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.narration.NarratedElementType;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;

import java.util.function.Consumer;

/** A rounded Vanta button: icon only (name on hover), or icon + label, or label only. */
public class VantaButton extends AbstractWidget {
	public interface IconPainter { void paint(GuiGraphics g, int x, int y, int size, int color); }

	private final IconPainter icon;
	private final Consumer<VantaButton> onPress;
	private float hover;

	public VantaButton(int x, int y, int w, int h, String label, IconPainter icon, Consumer<VantaButton> onPress) {
		super(x, y, w, h, Component.literal(label));
		this.icon = icon;
		this.onPress = onPress;
		if (icon != null && w < 60) {
			setTooltip(Tooltip.create(Ui.t(label)));
			setTooltipDelay(java.time.Duration.ofMillis(120));
		}
	}

	/** One of the bundled icons (assets/vanta/textures/gui/sprites/icon). */
	public static IconPainter icon(String name) {
		return (g, x, y, size, c) -> Ui.icon(g, name, x, y, size, c);
	}

	@Override
	protected void renderWidget(GuiGraphics g, int mx, int my, float delta) {
		hover += ((isHoveredOrFocused() ? 1f : 0f) - hover) * 0.35f;
		int x = getX(), y = getY(), w = getWidth(), h = getHeight();
		int r = Math.min(8, h / 3);
		Ui.round(g, x, y, w, h, r, Ui.mix(0xC20F0F13, 0xE81A1A21, hover));
		Ui.outline(g, x, y, w, h, r, Ui.mix(0x30FFFFFF, Ui.alpha(Ui.accent(), 0xE0), hover));
		int fg = active ? Ui.mix(0xFFDCDCE4, 0xFFFFFFFF, hover) : 0xFF6A6A74;
		int iconC = active ? Ui.mix(0xFFDCDCE4, Ui.accent(), hover) : 0xFF6A6A74;
		boolean labels = w >= 60 || icon == null;
		int is = Math.max(9, Math.min(14, h - 10));
		if (labels && icon == null) {
			String t = Ui.clip(getMessage().getString(), w - 10);
			Ui.text(g, t, x + (w - Ui.width(t)) / 2, y + (h - 8) / 2, fg);
		} else if (labels) {
			String t = Ui.clip(getMessage().getString(), w - is - 20);
			int tw = Ui.width(t) + is + 6;
			int sx = x + (w - tw) / 2;
			icon.paint(g, sx, y + (h - is) / 2, is, iconC);
			Ui.text(g, t, sx + is + 6, y + (h - 8) / 2, fg);
		} else {
			icon.paint(g, x + (w - is) / 2, y + (h - is) / 2, is, iconC);
		}
	}

	@Override
	public void onClick(MouseButtonEvent ev, boolean dbl) {
		onPress.accept(this);
	}

	@Override
	public void playDownSound(net.minecraft.client.sounds.SoundManager sm) {
		sm.play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
	}

	@Override
	protected void updateWidgetNarration(NarrationElementOutput out) {
		out.add(NarratedElementType.TITLE, getMessage());
	}
}
