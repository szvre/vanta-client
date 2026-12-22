package com.vantaclient.screen;

import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** The Vanta logo and name in a screen corner (title screen bottom-left, pause menu bottom-right). */
public class VantaBadge extends AbstractWidget {
	public static final Identifier LOGO = Identifier.fromNamespaceAndPath("vanta", "textures/gui/logo.png");
	/** The same logo in white, for buttons (like the one in the tab list). */
	public static final Identifier WHITE = Identifier.fromNamespaceAndPath("vanta", "textures/gui/logo_white.png");
	private static final int SIZE = 22;

	public VantaBadge(int screenWidth, int screenHeight, boolean left) {
		super(0, 0, 0, SIZE, Component.literal("Vanta Client"));
		setWidth(SIZE + 6 + Ui.widthBold("VANTA") + 5 + Ui.width("CLIENT"));
		setX(left ? 8 : screenWidth - getWidth() - 10);
		setY(screenHeight - SIZE - 8);
		active = false;
	}

	@Override
	protected void renderWidget(GuiGraphics g, int mx, int my, float delta) {
		if (!shown()) return;
		drawAt(g, getX(), getY());
	}

	private static boolean shown() {
		var c = com.vantaclient.config.VantaConfig.get();
		return c.cornerLogo && !c.hideClient;
	}

	/** The logo in the bottom-right corner of any screen. */
	public static void drawCorner(GuiGraphics g, int screenWidth, int screenHeight) {
		if (!shown()) return;
		int w = SIZE + 6 + Ui.widthBold("VANTA") + 5 + Ui.width("CLIENT");
		drawAt(g, screenWidth - w - 10, screenHeight - SIZE - 8);
	}

	private static void drawAt(GuiGraphics g, int x, int y) {
		g.blit(RenderPipelines.GUI_TEXTURED, LOGO, x, y, 0f, 0f, SIZE, SIZE, 128, 128, 128, 128);
		// "CLIENT" sits on the same baseline as "VANTA"
		int tx = x + SIZE + 6, ty = y + (SIZE - 8) / 2 + 1;
		Ui.textBold(g, "VANTA", tx, ty, 0xFFFFFFFF);
		Ui.text(g, "CLIENT", tx + Ui.widthBold("VANTA") + 5, ty, 0xFFA9B4FF);
	}

	@Override public boolean isMouseOver(double mx, double my) { return false; }

	@Override protected void updateWidgetNarration(NarrationElementOutput out) {}
}
