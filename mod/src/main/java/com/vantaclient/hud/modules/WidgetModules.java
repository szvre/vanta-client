package com.vantaclient.hud.modules;

import com.vantaclient.hud.Hud;
import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.Setting;
import com.vantaclient.hud.TextModule;
import com.vantaclient.util.Ui;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffectUtil;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;

/** Modules with more than one line of text: keystrokes, CPS, armour, potion effects. */
public final class WidgetModules {
	private WidgetModules() {}

	public static final class Cps extends TextModule {
		private boolean right = true;
		public Cps() {
			super("cps", "CPS", "Clicks per second over the last second (left | right).", Category.PVP, false, 0.01f, 0.43f);
			ownSettings.add(new Setting.Bool("right", "Show right clicks", () -> right, v -> right = v));
		}
		@Override protected String label() { return "CPS"; }
		@Override protected String value() { return right ? Hud.cps(0) + " | " + Hud.cps(1) : String.valueOf(Hud.cps(0)); }
	}

	/** Every frame's time as a bar: steady low bars are smooth, tall red bars are stutters. */
	public static final class FrameGraph extends HudModule {
		private int bars = 120;
		private float maxMs = 33.3f;
		private int barColor = 0xCC6CE3A0, spikeColor = 0xFFFF5A5A;

		public FrameGraph() {
			super("framegraph", "Frame graph", "Every frame's time as a bar. Tall red bars are stutters.", Category.INFO, false, 0.01f, 0.55f);
			ownSettings.add(new Setting.Num("bars", "Frames shown", 40, 240, 10, "", () -> (float) bars, v -> bars = Math.round(v)));
			ownSettings.add(new Setting.Num("maxMs", "Graph top", 10, 100, 5, " ms", () -> maxMs, v -> maxMs = v));
			ownSettings.add(new Setting.Color("bar", "Bar colour", () -> barColor, v -> barColor = v));
			ownSettings.add(new Setting.Color("spike", "Stutter colour", () -> spikeColor, v -> spikeColor = v));
		}

		@Override public int contentWidth(boolean p) { return bars; }
		@Override public int contentHeight(boolean p) { return 34; }

		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			double avg = Math.max(0.5, Hud.frameMs());
			for (int i = 0; i < bars; i++) {
				float ms = preview ? (float) (avg * (1 + 0.3 * Math.sin(i * 0.4)) + (i % 37 == 0 ? avg * 3 : 0)) : Hud.frameAgo(i);
				int bh = Math.max(1, Math.min(h, Math.round(ms / maxMs * h)));
				int x = w - 1 - i;
				g.fill(x, h - bh, x + 1, h, ms > Math.max(avg * 2.5, 8) ? spikeColor : barColor);
			}
			// a line at the average frame time
			int ay = h - Math.min(h, (int) Math.round(avg / maxMs * h));
			g.fill(0, ay, w, ay + 1, 0x66FFFFFF);
		}
	}

	public static final class Keystrokes extends HudModule {
		private boolean mouse = true;
		private boolean space = true;
		private boolean showCps = true;
		private int pressedColor = 0xD9FFFFFF;
		private int pressedText = 0xFF0B0B10;
		private static final int K = 22, GAP = 2;

		public Keystrokes() {
			super("keystrokes", "Keystrokes", "Shows movement keys and mouse buttons as you press them.", Category.PVP, false, 0.99f, 0.92f);
			background = false;
			bgColor = 0x8C0E0E12;
			ownSettings.add(new Setting.Bool("mouse", "Mouse buttons", () -> mouse, v -> mouse = v));
			ownSettings.add(new Setting.Bool("cps", "CPS on mouse buttons", () -> showCps, v -> showCps = v));
			ownSettings.add(new Setting.Bool("space", "Space bar", () -> space, v -> space = v));
			ownSettings.add(new Setting.Color("pressed", "Pressed key colour", () -> pressedColor, v -> pressedColor = v));
			ownSettings.add(new Setting.Color("pressedText", "Pressed text colour", () -> pressedText, v -> pressedText = v));
			ownSettings.add(new Setting.Color("keyBg", "Key colour", () -> keyBg, v -> keyBg = v));
		}
		private int keyBg = 0x8C0E0E12;

		@Override public int contentWidth(boolean p) { return K * 3 + GAP * 2; }
		@Override public int contentHeight(boolean p) { return K * 2 + GAP + (mouse ? K + GAP : 0) + (space ? 12 + GAP : 0); }

		private void key(GuiGraphics g, int x, int y, int w, int h, String label, boolean down, String sub) {
			Ui.round(g, x, y, w, h, Math.min(radius, 4), down ? pressedColor : keyBg);
			if (border) Ui.outline(g, x, y, w, h, Math.min(radius, 4), borderColor);
			int c = down ? pressedText : textColor;
			if (sub != null) {
				Ui.text(g, label, x + (w - Ui.width(label)) / 2, y + h / 2 - 8, c, shadow && !down);
				Ui.textScaled(g, sub, x + (w - Ui.width(sub) * 0.6f) / 2f, y + h / 2f + 2, 0.6f, c, false);
			} else {
				Ui.text(g, label, x + (w - Ui.width(label)) / 2, y + (h - 8) / 2 + 1, c, shadow && !down);
			}
		}

		private static String name(KeyMapping k) {
			String s = k.getTranslatedKeyMessage().getString();
			return s.length() > 3 ? s.substring(0, 3) : s.toUpperCase(Locale.ROOT);
		}

		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			var o = mc().options;
			int y = 0;
			key(g, K + GAP, y, K, K, name(o.keyUp), o.keyUp.isDown(), null);
			y += K + GAP;
			key(g, 0, y, K, K, name(o.keyLeft), o.keyLeft.isDown(), null);
			key(g, K + GAP, y, K, K, name(o.keyDown), o.keyDown.isDown(), null);
			key(g, (K + GAP) * 2, y, K, K, name(o.keyRight), o.keyRight.isDown(), null);
			y += K + GAP;
			if (mouse) {
				int mw = (w - GAP) / 2;
				key(g, 0, y, mw, K, "LMB", o.keyAttack.isDown(), showCps ? Hud.cps(0) + " CPS" : null);
				key(g, mw + GAP, y, w - mw - GAP, K, "RMB", o.keyUse.isDown(), showCps ? Hud.cps(1) + " CPS" : null);
				y += K + GAP;
			}
			if (space) {
				boolean d = o.keyJump.isDown();
				Ui.round(g, 0, y, w, 12, Math.min(radius, 4), d ? pressedColor : keyBg);
				Ui.rect(g, w / 2 - 12, y + 6, 24, 1, d ? pressedText : textColor);
			}
		}
	}

	public static final class Armour extends HudModule {
		private boolean vertical = true;
		private int mode = 0; // 0 durability left, 1 percent, 2 none
		public Armour() {
			super("armour", "Armour", "Armour and held item with durability.", Category.PLAYER, false, 0.99f, 0.50f);
			ownSettings.add(new Setting.Bool("vertical", "Vertical list", () -> vertical, v -> vertical = v));
			ownSettings.add(new Setting.Choice("mode", "Durability", new String[]{"Points left", "Percent", "Hidden"}, () -> mode, v -> mode = v));
		}
		@Override protected boolean hasLabel() { return false; }

		private List<ItemStack> items(boolean preview) {
			List<ItemStack> out = new ArrayList<>();
			if (mc().player != null) {
				for (EquipmentSlot s : new EquipmentSlot[]{EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND}) {
					ItemStack st = mc().player.getItemBySlot(s);
					if (!st.isEmpty()) out.add(st);
				}
			}
			if (out.isEmpty() && preview) {
				out.add(new ItemStack(Items.DIAMOND_HELMET));
				out.add(new ItemStack(Items.DIAMOND_CHESTPLATE));
				out.add(new ItemStack(Items.DIAMOND_LEGGINGS));
				out.add(new ItemStack(Items.DIAMOND_BOOTS));
			}
			return out;
		}
		private String label(ItemStack s) {
			if (mode == 2 || !s.isDamageableItem()) return s.getCount() > 1 ? String.valueOf(s.getCount()) : "";
			int left = s.getMaxDamage() - s.getDamageValue();
			return mode == 0 ? String.valueOf(left) : left * 100 / Math.max(1, s.getMaxDamage()) + "%";
		}
		private int textW(boolean preview) {
			int m = 0;
			for (ItemStack s : items(preview)) m = Math.max(m, Ui.width(label(s)));
			return m;
		}
		@Override public boolean visible() { return !items(false).isEmpty(); }
		@Override public int contentWidth(boolean p) {
			int n = items(p).size();
			return vertical ? 18 + textW(p) : Math.max(1, n) * (18 + Math.max(16, textW(p))) - 2;
		}
		@Override public int contentHeight(boolean p) { return vertical ? Math.max(1, items(p).size()) * 18 - 2 : 16; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			int i = 0;
			for (ItemStack s : items(preview)) {
				int x = vertical ? 0 : i * (18 + Math.max(16, textW(preview)));
				int y = vertical ? i * 18 : 0;
				g.renderItem(s, x, y);
				String l = label(s);
				int c = textColor;
				if (s.isDamageableItem() && mode != 2) {
					float f = 1f - s.getDamageValue() / (float) Math.max(1, s.getMaxDamage());
					if (f < 0.15f) c = 0xFFFF5555;
					else if (f < 0.4f) c = 0xFFFFC857;
				}
				Ui.text(g, l, x + 18, y + 5, c, shadow);
				i++;
			}
		}
	}

	public static final class Potions extends HudModule {
		private boolean icons = true;
		private boolean hideVanilla = false;
		public Potions() {
			super("potions", "Potion effects", "Active effects with level and time left.", Category.PLAYER, false, 0.99f, 0.20f);
			ownSettings.add(new Setting.Bool("icons", "Effect icons", () -> icons, v -> icons = v));
		}
		@Override protected boolean hasLabel() { return false; }

		private Collection<MobEffectInstance> effects() {
			return mc().player == null ? List.of() : mc().player.getActiveEffects();
		}
		private String line(MobEffectInstance e) {
			String n = e.getEffect().value().getDisplayName().getString();
			int amp = e.getAmplifier();
			if (amp > 0) n += " " + roman(amp + 1);
			float rate = mc().level == null ? 20f : mc().level.tickRateManager().tickrate();
			return n + "  " + MobEffectUtil.formatDuration(e, 1.0f, rate).getString();
		}
		@Override public boolean visible() { return !effects().isEmpty(); }
		@Override public int contentWidth(boolean p) {
			int m = 0;
			for (MobEffectInstance e : effects()) m = Math.max(m, Ui.width(line(e)));
			if (effects().isEmpty() && p) m = Ui.width("Speed II  1:30");
			return m + (icons ? 20 : 0);
		}
		@Override public int contentHeight(boolean p) {
			int n = effects().size();
			if (n == 0 && p) n = 2;
			return Math.max(1, n) * 20 - 2;
		}
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			int y = 0;
			if (effects().isEmpty() && preview) {
				for (String s : new String[]{"Speed II  1:30", "Strength  0:45"}) {
					Ui.text(g, s, (icons ? 20 : 0) + alignX(Ui.width(s), w - (icons ? 20 : 0)), y + 5, textColor, shadow);
					y += 20;
				}
				return;
			}
			for (MobEffectInstance e : effects()) {
				if (icons) g.blitSprite(RenderPipelines.GUI_TEXTURED, Gui.getMobEffectSprite(e.getEffect()), 0, y, 18, 18);
				String s = line(e);
				int c = e.getEffect().value().isBeneficial() ? textColor : 0xFFFF8080;
				Ui.text(g, s, (icons ? 20 : 0) + alignX(Ui.width(s), w - (icons ? 20 : 0)), y + 5, c, shadow);
				y += 20;
			}
		}
		public boolean hideVanilla() { return hideVanilla; }
	}

	static String roman(int n) {
		String[] r = {"", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"};
		return n >= 0 && n < r.length ? r[n] : String.valueOf(n);
	}
}
