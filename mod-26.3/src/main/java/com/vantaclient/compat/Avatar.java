package com.vantaclient.compat;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.model.Model;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.resources.Identifier;

/** Version-specific 3D player preview call (26.3). */
public final class Avatar {
	private Avatar() {}

	public static Object model(ModelPart root, boolean slim) {
		return new Model.Simple(root, RenderTypes::entityTranslucent);
	}

	public static void draw(GuiGraphicsExtractor g, Object model, Identifier texture, float scale, float rotX, float rotY, float pivotY, int x0, int y0, int x1, int y1) {
		g.skin((Model.Simple) model, texture, scale, rotX, rotY, pivotY, x0, y0, x1, y1);
	}
}
