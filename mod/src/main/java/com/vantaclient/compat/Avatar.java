package com.vantaclient.compat;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.resources.Identifier;

/** Version-specific 3D player preview call (1.21.11; mod-26.3 has its own copy). */
public final class Avatar {
	private Avatar() {}

	public static Object model(ModelPart root, boolean slim) {
		return new PlayerModel(root, slim);
	}

	public static void draw(GuiGraphics g, Object model, Identifier texture, float scale, float rotX, float rotY, float pivotY, int x0, int y0, int x1, int y1) {
		g.submitSkinRenderState((PlayerModel) model, texture, scale, rotX, rotY, pivotY, x0, y0, x1, y1);
	}
}
