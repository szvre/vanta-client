package com.vantaclient.screen;

import com.mojang.blaze3d.platform.NativeImage;
import com.vantaclient.compat.Avatar;
import com.vantaclient.mixin.TextureManagerAccessor;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.model.geom.ModelLayers;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.geom.PartPose;
import net.minecraft.client.model.geom.builders.CubeDeformation;
import net.minecraft.client.model.geom.builders.CubeListBuilder;
import net.minecraft.client.model.geom.builders.LayerDefinition;
import net.minecraft.client.model.geom.builders.MeshDefinition;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;

/**
 * Your player in 3D, with its cape, drawn in one pass like in game. The skin (64x64) and the cape
 * (64x32) are copied side by side into one 128x64 texture, and the model's cape cube reads the
 * right half, so the cape sits behind your back with proper depth.
 */
public class AvatarWidget extends AbstractWidget {
	private static final Identifier COMBINED = Identifier.fromNamespaceAndPath("vanta", "avatar/skin_and_cape");
	private static Object wide, slim, wideCape, slimCape;
	private static DynamicTexture combined;
	private static Identifier builtSkin, builtCape;
	private static final Map<Identifier, NativeImage> resourceImages = new HashMap<>();

	private final Supplier<PlayerSkin> skin;
	/** Developer self-test: start turned this far (degrees), e.g. to look at the cape. */
	public static float testYaw = Float.NaN;
	private static final float REST_X = -5f, REST_Y = 30f;
	private float rotX = REST_X, rotY = Float.isNaN(testYaw) ? REST_Y : testYaw;
	private float standing = 1f;
	private long standingAt = System.nanoTime();

	/** 1 while the player stands the way it started, fading to 0 when it is turned or tilted (its shadow follows this). */
	float standing() {
		float turned = Math.abs(net.minecraft.util.Mth.wrapDegrees(rotY - REST_Y)) / 35f, tilted = Math.abs(rotX - REST_X) / 12f;
		float want = Math.max(0f, 1f - Math.max(turned, tilted));
		long now = System.nanoTime();
		standing += (want - standing) * Math.min(1f, (now - standingAt) / 1e9f * 9f);
		standingAt = now;
		return standing;
	}

	/** Developer self-test: as if dragged by this much. */
	public void turnForTest(float yaw, float pitch) { rotY += yaw; rotX += pitch; }

	public AvatarWidget(int x, int y, int w, int h, Supplier<PlayerSkin> skin) {
		super(x, y, w, h, Component.literal("Your player"));
		this.skin = skin;
		if (wide == null) {
			var models = Minecraft.getInstance().getEntityModels();
			wide = Avatar.model(models.bakeLayer(ModelLayers.PLAYER), false);
			slim = Avatar.model(models.bakeLayer(ModelLayers.PLAYER_SLIM), true);
			wideCape = Avatar.model(withCape(false), false);
			slimCape = Avatar.model(withCape(true), true);
		}
	}

	private static ModelPart withCape(boolean slimArms) {
		MeshDefinition mesh = PlayerModel.createMesh(CubeDeformation.NONE, slimArms);
		mesh.getRoot().getChild("body").addOrReplaceChild("cape",
				CubeListBuilder.create().texOffs(64, 0).addBox(-5.0F, 0.0F, -1.0F, 10.0F, 16.0F, 1.0F),
				// turned to face backwards (so its outer art shows), hanging from the shoulders with its
				// bottom swung out behind the legs; xRot is applied before the turn, hence negative
				PartPose.offsetAndRotation(0.0F, 0.0F, 2.0F, -0.2F, (float) Math.PI, 0.0F));
		return LayerDefinition.create(mesh, 128, 64).bakeRoot();
	}

	/** The pixels behind a texture: downloaded skins/capes keep theirs, built-in ones come from resources. */
	private static NativeImage pixels(Identifier id) {
		Minecraft mc = Minecraft.getInstance();
		AbstractTexture t = ((TextureManagerAccessor) mc.getTextureManager()).vanta$byPath().get(id);
		if (t instanceof DynamicTexture d) return d.getPixels();
		if (resourceImages.containsKey(id)) return resourceImages.get(id);
		NativeImage img = null;
		if (mc.getResourceManager().getResource(id).isPresent()) {
			try (InputStream in = mc.getResourceManager().open(id)) {
				img = NativeImage.read(in);
			} catch (Exception ignored) {
			}
			resourceImages.put(id, img);
		}
		return img;
	}

	/** Builds the skin + cape texture; false while either image isn't loaded yet. */
	private static boolean build(Identifier skinId, Identifier capeId) {
		if (combined != null && Objects.equals(skinId, builtSkin) && Objects.equals(capeId, builtCape)) return true;
		NativeImage s = pixels(skinId), c = pixels(capeId);
		if (s == null || c == null || c.getWidth() < 64) return false;
		Minecraft mc = Minecraft.getInstance();
		if (combined == null) {
			combined = new DynamicTexture(() -> "vanta avatar", new NativeImage(128, 64, true));
			mc.getTextureManager().register(COMBINED, combined);
		}
		NativeImage out = combined.getPixels();
		out.fillRect(0, 0, 128, 64, 0);
		int sh = Math.min(64, s.getHeight()), sw = Math.min(64, s.getWidth());
		for (int y = 0; y < sh; y++) for (int x = 0; x < sw; x++) out.setPixel(x, y, s.getPixel(x, y));
		// HD capes (128x64, 256x128...) are sampled down to 64x32
		float step = c.getWidth() / 64f;
		for (int y = 0; y < 32; y++) for (int x = 0; x < 64; x++) {
			int sx = Math.min(c.getWidth() - 1, (int) (x * step)), sy = Math.min(c.getHeight() - 1, (int) (y * step));
			out.setPixel(64 + x, y, c.getPixel(sx, sy));
		}
		combined.upload();
		builtSkin = skinId;
		builtCape = capeId;
		return true;
	}

	@Override
	protected void renderWidget(GuiGraphics g, int mx, int my, float delta) {
		PlayerSkin s = skin.get();
		if (s == null) return;
		float scale = 0.97f * getHeight() / 2.125f;
		boolean isSlim = s.model() == PlayerModelType.SLIM;
		Identifier capeTex = s.cape() != null ? s.cape().texturePath() : null;
		if (capeTex != null && build(s.body().texturePath(), capeTex)) {
			Avatar.draw(g, isSlim ? slimCape : wideCape, COMBINED, scale, rotX, rotY, -1.0625f, getX(), getY(), getRight(), getBottom());
		} else {
			Avatar.draw(g, isSlim ? slim : wide, s.body().texturePath(), scale, rotX, rotY, -1.0625f, getX(), getY(), getRight(), getBottom());
		}
	}

	@Override
	protected void onDrag(MouseButtonEvent ev, double dx, double dy) {
		rotX = Math.max(-50f, Math.min(50f, rotX - (float) dy * 2.5f));
		rotY += (float) dx * 2.5f;
	}

	@Override public void playDownSound(net.minecraft.client.sounds.SoundManager sm) {}

	@Override protected void updateWidgetNarration(NarrationElementOutput out) {}
}
