package com.vantaclient.screen;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import com.vantaclient.skin.SkinStore;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerSkin;

import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Vanta's title screen and pause menu additions: your player (with cape) on the left of the
 * title screen, a column of Vanta buttons on the right of both, and the Vanta logo in a corner.
 * Each button opens its own screen.
 */
public final class TitleLayout {
	private TitleLayout() {}

	/** Essential draws its own avatar and side menu in the same places; Vanta stays out of its way. */
	public static boolean enabled() {
		FabricLoader fl = FabricLoader.getInstance();
		return VantaConfig.get().titleScreen && !VantaConfig.get().hideClient && !fl.isModLoaded("essential") && !fl.isModLoaded("essential-container");
	}

	/** Your skin as other players see it, with a just-applied skin and your Vanta cape on top. */
	public static Supplier<PlayerSkin> ownSkin() {
		Minecraft mc = Minecraft.getInstance();
		Supplier<PlayerSkin> lookup = mc.getSkinManager().createLookup(mc.getGameProfile(), false);
		return () -> {
			PlayerSkin s = com.vantaclient.skin.LastSkin.orLast(lookup.get());
			PlayerSkin o = SkinStore.ownOverride();
			if (o != null) s = new PlayerSkin(o.body(), s.cape(), s.elytra(), o.model(), s.secure());
			if (com.vantaclient.skin.Capes.officialChanged()) s = new PlayerSkin(s.body(), com.vantaclient.skin.Capes.officialNow(), s.elytra(), s.model(), s.secure());
			ClientAsset.Texture cape = VantaClient.localCape();
			if (cape != null) s = new PlayerSkin(s.body(), cape, s.elytra(), s.model(), s.secure());
			return s;
		};
	}

	public static void addTitle(Screen screen, Consumer<AbstractWidget> add, int width, int height) {
		if (!enabled()) return;
		Minecraft mc = Minecraft.getInstance();
		int sideSpace = width / 2 - 128;
		if (sideSpace >= 50) {
			int h = Math.min((int) (height * 0.42f), 150);
			int w = Math.min((int) (h * 0.6f), sideSpace - 10);
			// like Essential: the player stands left of the buttons, a little below the middle
			int cx = Math.max(w / 2 + 6, Math.min(sideSpace / 2, (int) (width * 0.17f)));
			int y = Math.max(4, (int) (height * 0.5f) - h / 2);
			y = Math.min(y, height - h - 34);
			add.accept(new AvatarWidget(cx - w / 2, y, w, h, ownSkin()));
			add.accept(new VantaButton(cx - 11, y + h + 6, 22, 22, "Wardrobe", VantaButton.icon("shirt"), b -> mc.setScreen(new WardrobeScreen(screen))));
		}
		column(screen, add, width, height, true);
		// bottom-right, in the same spot as in the pause menu (the copyright line moved left)
		add.accept(new VantaBadge(width, height, false));
	}

	public static void addPause(Screen screen, Consumer<AbstractWidget> add, int width, int height) {
		if (enabled()) column(screen, add, width, height, false);
	}

	/** The right-hand column: icon-only squares, the name shows on hover. */
	private static void column(Screen screen, Consumer<AbstractWidget> add, int width, int height, boolean title) {
		Minecraft mc = Minecraft.getInstance();
		if (width / 2 - 128 < 30) return;
		Supplier<PlayerSkin> skin = ownSkin();
		Object[][] items = {
				{"Vanta menu", VantaButton.icon("vanta-white"), (Runnable) () -> mc.setScreen(new VantaMenuScreen(screen))},
				{"Wardrobe", VantaButton.icon("shirt"), (Runnable) () -> mc.setScreen(new WardrobeScreen(screen))},
				{"Friends", VantaButton.icon("users"), (Runnable) () -> mc.setScreen(new FriendsScreen(screen))},
				{"Screenshots", VantaButton.icon("image"), (Runnable) () -> mc.setScreen(new ScreenshotsScreen(screen))},
				{"Account", (VantaButton.IconPainter) (g, x, y, s, c) -> PlayerFaceRenderer.draw(g, skin.get(), x, y, s), null},
		};
		int size = 24, gap = 6;
		int total = items.length * (size + gap) - gap;
		// in from the edge like Essential, never over the vanilla buttons
		int x = Math.max(width / 2 + 132, width - size - Math.max(24, (int) (width * 0.07f)));
		// same spot on the title screen and in the game menu, a little below the middle
		int y0 = (int) (height * (title ? 0.55f : 0.47f)) - total / 2;
		y0 = Math.max(8, Math.min(y0, height - 40 - total));
		for (int i = 0; i < items.length; i++) {
			Object[] it = items[i];
			Runnable r = (Runnable) it[2];
			add.accept(new VantaButton(x, y0 + i * (size + gap), size, size, (String) it[0], (VantaButton.IconPainter) it[1],
					b -> { if (r != null) r.run(); else mc.setScreen(new AccountScreen(screen, b)); }));
		}
	}
}
