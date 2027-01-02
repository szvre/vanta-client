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
import com.vantaclient.hud.VanillaElement;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.HumanoidArm;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;

/** Modules with more than one line of text: keystrokes, CPS, armour, potion effects. */
public final class WidgetModules {
	private WidgetModules() {}

	public static final class Cps extends TextModule {
		private boolean right = true, left = true, idle = false;
		private int between = 0;
		private static final String[] GAPS = {" | ", " / ", " - ", "  "};
		public Cps() {
			super("cps", "CPS", "Clicks per second over the last second (left | right).", Category.PVP, false, 0.01f, 0.43f);
			ownSettings.add(new Setting.Bool("left", "Show left clicks", () -> left, v -> left = v));
			ownSettings.add(new Setting.Bool("right", "Show right clicks", () -> right, v -> right = v));
			ownSettings.add(new Setting.Choice("between", "Between them", new String[]{"Line", "Slash", "Dash", "Space"}, () -> between, v -> between = v).when(() -> left && right));
			ownSettings.add(new Setting.Bool("idle", "Hide while you are not clicking", () -> idle, v -> idle = v));
		}
		@Override protected String label() { return "CPS"; }
		@Override protected String value() {
			int l = Hud.cps(0), r = Hud.cps(1);
			if (idle && (left || !right ? l : 0) + (right ? r : 0) == 0) return null;
			return left && right ? l + GAPS[between] + r : String.valueOf(right ? r : l);
		}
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
		private int K = 22, GAP = 2, fade = 0;
		private boolean move = true, arrows = false;
		private final float[] level = new float[7]; // how far each key has gone to its pressed colour
		private long lastFrame;
		private float step;

		public Keystrokes() {
			super("keystrokes", "Keystrokes", "Shows movement keys and mouse buttons as you press them.", Category.PVP, false, 0.99f, 0.92f);
			background = false;
			bgColor = 0x8C0E0E12;
			ownSettings.add(new Setting.Bool("move", "Movement keys", () -> move, v -> move = v));
			ownSettings.add(new Setting.Bool("arrows", "Arrows instead of letters", () -> arrows, v -> arrows = v).when(() -> move));
			ownSettings.add(new Setting.Bool("mouse", "Mouse buttons", () -> mouse, v -> mouse = v));
			ownSettings.add(new Setting.Bool("cps", "CPS on mouse buttons", () -> showCps, v -> showCps = v));
			ownSettings.add(new Setting.Bool("space", "Space bar", () -> space, v -> space = v));
			ownSettings.add(new Setting.Num("keySize", "Key size", 18, 32, 1, "px", () -> (float) K, v -> K = Math.round(v)));
			ownSettings.add(new Setting.Num("gap", "Space between keys", 0, 8, 1, "px", () -> (float) GAP, v -> GAP = Math.round(v)));
			ownSettings.add(new Setting.Num("fade", "Fade", 0, 400, 20, " ms", () -> (float) fade, v -> fade = Math.round(v)));
			ownSettings.add(new Setting.Color("pressed", "Pressed key colour", () -> pressedColor, v -> pressedColor = v));
			ownSettings.add(new Setting.Color("pressedText", "Pressed text colour", () -> pressedText, v -> pressedText = v));
			ownSettings.add(new Setting.Color("keyBg", "Key colour", () -> keyBg, v -> keyBg = v));
		}
		private int keyBg = 0x8C0E0E12;

		@Override public int contentWidth(boolean p) { return K * 3 + GAP * 2; }
		@Override public int contentHeight(boolean p) { return Math.max(12, (move ? (K + GAP) * 2 : 0) + (mouse ? K + GAP : 0) + (space ? 12 + GAP : 0) - GAP); }

		/** 0 = up, 1 = down, and on the way between them when keys fade. */
		private float pressed(int i, boolean down) {
			level[i] = down ? Math.min(1, level[i] + step) : Math.max(0, level[i] - step);
			return level[i];
		}

		private void key(GuiGraphics g, int i, int x, int y, int w, int h, String label, boolean isDown, String sub) {
			float t = pressed(i, isDown);
			boolean down = t > 0.5f;
			Ui.round(g, x, y, w, h, Math.min(radius, 4), Ui.mix(keyBg, pressedColor, t));
			if (border) Ui.outline(g, x, y, w, h, Math.min(radius, 4), borderColor);
			int c = Ui.mix(textColor, pressedText, t);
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
			long now = System.nanoTime();
			step = fade == 0 ? 1 : Math.min(1, (now - lastFrame) / 1e6f / fade);
			lastFrame = now;
			int y = 0;
			if (move) {
				key(g, 0, K + GAP, y, K, K, arrows ? "↑" : name(o.keyUp), o.keyUp.isDown(), null);
				y += K + GAP;
				key(g, 1, 0, y, K, K, arrows ? "←" : name(o.keyLeft), o.keyLeft.isDown(), null);
				key(g, 2, K + GAP, y, K, K, arrows ? "↓" : name(o.keyDown), o.keyDown.isDown(), null);
				key(g, 3, (K + GAP) * 2, y, K, K, arrows ? "→" : name(o.keyRight), o.keyRight.isDown(), null);
				y += K + GAP;
			}
			if (mouse) {
				int mw = (w - GAP) / 2;
				key(g, 4, 0, y, mw, K, "LMB", o.keyAttack.isDown(), showCps ? Hud.cps(0) + " CPS" : null);
				key(g, 5, mw + GAP, y, w - mw - GAP, K, "RMB", o.keyUse.isDown(), showCps ? Hud.cps(1) + " CPS" : null);
				y += K + GAP;
			}
			if (space) {
				float t = pressed(6, o.keyJump.isDown());
				Ui.round(g, 0, y, w, 12, Math.min(radius, 4), Ui.mix(keyBg, pressedColor, t));
				if (border) Ui.outline(g, 0, y, w, 12, Math.min(radius, 4), borderColor);
				Ui.rect(g, w / 2 - 12, y + 6, 24, 1, Ui.mix(textColor, pressedText, t));
			}
		}
	}

	public static final class Armour extends HudModule {
		private int style = 0; // 0 list, 1 hotbar boxes
		private boolean vertical = true;
		private int place = 0; // 0 free, 1 left of the hotbar, 2 right of the hotbar
		private int mode = 0; // 0 durability left, 1 percent, 2 none
		private boolean held = true, offhand = false, empty = false, bar = true, flash = true, reverse = false, wear = true;

		public Armour() {
			super("armour", "Armour", "Armour and held item with durability, as a list or as hotbar boxes.", Category.PLAYER, false, 0.99f, 0.50f);
			ownSettings.add(new Setting.Choice("style", "Style", new String[]{"List", "Hotbar boxes"}, () -> style, v -> style = v));
			ownSettings.add(new Setting.Choice("place", "Place", new String[]{"Free", "Left of the hotbar", "Right of the hotbar"}, () -> place, this::putAt));
			ownSettings.add(new Setting.Bool("vertical", "Vertical (below each other)", () -> vertical, v -> { vertical = v; if (v) place = 0; })); // next to the hotbar there is only room for a row
			ownSettings.add(new Setting.Choice("mode", "Durability number", new String[]{"Points left", "Percent", "Hidden"}, () -> mode, v -> mode = v));
			ownSettings.add(new Setting.Bool("bar", "Durability bar", () -> bar, v -> bar = v));
			ownSettings.add(new Setting.Bool("held", "Item in your hand", () -> held, v -> held = v));
			ownSettings.add(new Setting.Bool("offhand", "Item in your other hand", () -> offhand, v -> offhand = v));
			ownSettings.add(new Setting.Bool("empty", "Show empty slots", () -> empty, v -> empty = v));
			ownSettings.add(new Setting.Bool("flash", "Blink when almost broken", () -> flash, v -> flash = v));
			ownSettings.add(new Setting.Bool("reverse", "Other way round", () -> reverse, v -> reverse = v));
			ownSettings.add(new Setting.Bool("wear", "Colour worn numbers", () -> wear, v -> wear = v));
		}
		@Override protected boolean hasLabel() { return false; }
		@Override protected boolean framed() { return style == 0; }
		@Override protected void detach() { place = 0; }
		/** 0 free, 1 left of the hotbar, 2 right of it (there always as one row of hotbar boxes). */
		public void putAt(int v) { place = v; if (v != 0) { style = 1; vertical = false; } }

		@Override
		protected int[] anchor(int sw, int sh, int w, int h) {
			if (place == 0) return null;
			// next to the hotbar wherever it has been moved to, clear of the box for the other hand
			int[] hb = VanillaElement.HOTBAR.box(sw, sh);
			float s = VanillaElement.HOTBAR.scale;
			var p = mc().player;
			boolean offLeft = p == null || p.getMainArm() == HumanoidArm.RIGHT;
			boolean off = p != null && !p.getOffhandItem().isEmpty();
			int gap = Math.round(4 * s), offW = off && (place == 1) == offLeft ? Math.round(29 * s) : 0;
			int bottom = hb[1] + hb[3];
			return new int[]{place == 1 ? hb[0] - gap - offW - w : hb[0] + hb[2] + gap + offW, bottom - h};
		}

		private List<ItemStack> items(boolean preview) {
			List<ItemStack> out = new ArrayList<>();
			boolean any = false;
			if (mc().player != null) {
				List<EquipmentSlot> slots = new ArrayList<>(List.of(EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET));
				if (held) slots.add(EquipmentSlot.MAINHAND);
				if (offhand) slots.add(EquipmentSlot.OFFHAND);
				for (EquipmentSlot s : slots) {
					ItemStack st = mc().player.getItemBySlot(s);
					if (!st.isEmpty()) any = true;
					if (!st.isEmpty() || empty) out.add(st);
				}
			}
			if (reverse) java.util.Collections.reverse(out);
			if (!any && preview) {
				out.clear();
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
		private static float left(ItemStack s) { return s.isDamageableItem() ? 1f - s.getDamageValue() / (float) Math.max(1, s.getMaxDamage()) : 1f; }
		private int colour(ItemStack s) { if (!wear) return textColor; float f = left(s); return f < 0.15f ? 0xFFFF5555 : f < 0.4f ? 0xFFFFC857 : textColor; }

		@Override public boolean visible() { return empty || !items(false).isEmpty(); }
		private int numbers() { return mode != 2 ? 8 : 0; }

		@Override public int contentWidth(boolean p) {
			int n = Math.max(1, items(p).size());
			if (style == 1) return vertical ? 22 + (mode != 2 ? 3 + textW(p) : 0) : 20 * n + 2;
			return vertical ? 18 + textW(p) : n * (18 + Math.max(16, textW(p))) - 2;
		}
		@Override public int contentHeight(boolean p) {
			int n = Math.max(1, items(p).size());
			if (style == 1) return vertical ? 20 * n + 2 : 22 + numbers();
			return vertical ? n * 18 - 2 : 16;
		}

		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			List<ItemStack> items = items(preview);
			boolean blink = flash && (System.currentTimeMillis() / 350) % 2 == 0;
			if (style == 1) {
				int top = vertical ? 0 : numbers();
				Slots.draw(g, 0, top, Math.max(1, items.size()), vertical);
				for (int i = 0; i < items.size(); i++) {
					ItemStack s = items.get(i);
					int x = 3 + (vertical ? 0 : i * 20), y = top + 3 + (vertical ? i * 20 : 0);
					if (s.isEmpty()) continue;
					if (blink && left(s) < 0.1f) g.fill(x, y, x + 16, y + 16, 0x90FF3030);
					g.renderItem(s, x, y);
					if (bar) g.renderItemDecorations(mc().font, s, x, y);
					String l = label(s);
					if (l.isEmpty() || !s.isDamageableItem()) continue;
					if (vertical) Ui.text(g, l, 25, y + 4, colour(s), shadow);
					else {
						float k = Math.min(0.75f, 19f / Math.max(1, Ui.width(l)));
						Ui.textScaled(g, l, x + 8 - Ui.width(l) * k / 2, 0.5f, k, colour(s), shadow);
					}
				}
				return;
			}
			int step = 18 + Math.max(16, textW(preview));
			for (int i = 0; i < items.size(); i++) {
				ItemStack s = items.get(i);
				int x = vertical ? 0 : i * step, y = vertical ? i * 18 : 0;
				if (s.isEmpty()) continue;
				if (blink && left(s) < 0.1f) g.fill(x, y, x + 16, y + 16, 0x90FF3030);
				g.renderItem(s, x, y);
				if (bar && s.isDamageableItem()) g.renderItemDecorations(mc().font, s, x, y);
				Ui.text(g, label(s), x + 18, y + 5, colour(s), shadow);
			}
		}
	}

	/** Boxes cut out of the hotbar's own picture, so they match it in every resource pack. */
	static final class Slots {
		private static final Identifier HOTBAR = Identifier.withDefaultNamespace("hud/hotbar");
		private static void part(GuiGraphics g, int u, int v, int x, int y, int w, int h) {
			g.blitSprite(RenderPipelines.GUI_TEXTURED, HOTBAR, 182, 22, u, v, x, y, w, h);
		}
		/** n boxes in a row or a column: 20 px each plus a 2 px frame around all of them. */
		static void draw(GuiGraphics g, int x, int y, int n, boolean vertical) {
			if (vertical) for (int i = 0; i < n; i++) {
				int h = i == n - 1 ? 2 : 0;
				part(g, 0, i == 0 ? 0 : 1, x, y + (i == 0 ? 0 : 1 + i * 20), 21, i == 0 ? 21 : 20);
				part(g, 181, i == 0 ? 0 : 1, x + 21, y + (i == 0 ? 0 : 1 + i * 20), 1, i == 0 ? 21 : 20);
				if (h > 0) { part(g, 0, 21, x, y + n * 20 + 1, 21, 1); part(g, 181, 21, x + 21, y + n * 20 + 1, 1, 1); }
			} else {
				for (int i = 0; i < n; i += 9) {
					int k = Math.min(9, n - i);
					part(g, i == 0 ? 0 : 1, 0, x + (i == 0 ? 0 : 1 + i * 20), y, k * 20 + (i == 0 ? 1 : 0), 22);
				}
				part(g, 181, 0, x + n * 20 + 1, y, 1, 22);
			}
		}
	}

	public static final class Potions extends HudModule {
		private boolean icons = true, names = true, time = true, under = false, beside = false, ambient = true, blink = false, roman = true, effectColour = false;
		private int order = 0, gap = 2;
		private List<MobEffectInstance> sorted = List.of();
		private long sortedAt;
		private boolean hideVanilla = false;
		public Potions() {
			super("potions", "Potion effects", "Active effects with level and time left.", Category.PLAYER, false, 0.99f, 0.20f);
			ownSettings.add(new Setting.Bool("icons", "Effect icons", () -> icons, v -> icons = v));
			ownSettings.add(new Setting.Bool("names", "Effect names", () -> names, v -> names = v));
			ownSettings.add(new Setting.Bool("time", "Time left", () -> time, v -> time = v));
			ownSettings.add(new Setting.Bool("under", "Time under the name", () -> under, v -> under = v).when(() -> names && time));
			ownSettings.add(new Setting.Choice("layout", "Layout", new String[]{"Below each other", "Side by side"}, () -> beside ? 1 : 0, v -> beside = v == 1));
			ownSettings.add(new Setting.Choice("order", "Order", new String[]{"Minecraft's", "Ends first", "Ends last", "A to Z"}, () -> order, v -> order = v));
			ownSettings.add(new Setting.Num("gap", "Space between", 0, 16, 1, "px", () -> (float) gap, v -> gap = Math.round(v)));
			ownSettings.add(new Setting.Bool("roman", "Levels as II instead of 2", () -> roman, v -> roman = v));
			ownSettings.add(new Setting.Bool("effectColour", "Names in the colour of the effect", () -> effectColour, v -> effectColour = v));
			ownSettings.add(new Setting.Bool("blink", "Blink in the last 10 seconds", () -> blink, v -> blink = v));
			ownSettings.add(new Setting.Bool("ambient", "Also from beacons", () -> ambient, v -> ambient = v));
		}
		@Override protected boolean hasLabel() { return false; }

		private Collection<MobEffectInstance> effects() {
			if (mc().player == null) return List.of();
			if (order == 0 && ambient) return mc().player.getActiveEffects();
			long now = System.currentTimeMillis();
			if (now - sortedAt < 100 && now >= sortedAt) return sorted;
			sortedAt = now;
			var out = new ArrayList<>(mc().player.getActiveEffects());
			if (!ambient) out.removeIf(MobEffectInstance::isAmbient);
			java.util.Comparator<MobEffectInstance> byTime = java.util.Comparator.comparingInt(e -> e.isInfiniteDuration() ? Integer.MAX_VALUE : e.getDuration());
			if (order == 1) out.sort(byTime);
			else if (order == 2) out.sort(byTime.reversed());
			else if (order == 3) out.sort(java.util.Comparator.comparing(e -> e.getEffect().value().getDisplayName().getString()));
			return sorted = out;
		}
		private String level(int n) { return roman ? WidgetModules.roman(n) : String.valueOf(n); }
		private boolean two() { return under && names && time; }
		private String line(MobEffectInstance e) {
			String n = e.getEffect().value().getDisplayName().getString();
			int amp = e.getAmplifier();
			if (amp > 0) n += " " + level(amp + 1);
			float rate = mc().level == null ? 20f : mc().level.tickRateManager().tickrate();
			String t = MobEffectUtil.formatDuration(e, 1.0f, rate).getString();
			if (!time) return names ? n : amp > 0 ? level(amp + 1) : "";
			return names ? n + (two() ? "\n" : "  ") + t : amp > 0 ? level(amp + 1) + "  " + t : t;
		}
		@Override public boolean visible() { return !effects().isEmpty(); }
		/** What is drawn: one text per effect, with examples in the editor while there are none. */
		private List<String> lines(boolean p) {
			List<String> out = new ArrayList<>();
			for (MobEffectInstance e : effects()) out.add(line(e));
			if (out.isEmpty() && p) {
				String gap = two() ? "\n" : "  ";
				out.add((names ? "Speed " : "") + level(2) + (time ? gap + "1:30" : ""));
				out.add((names ? "Strength" : "") + (time ? (names ? gap : "") + "0:45" : ""));
			}
			return out;
		}
		private int textWidth(String s) {
			int i = s.indexOf('\n');
			return i < 0 ? Ui.width(s) : Math.max(Ui.width(s.substring(0, i)), Ui.width(s.substring(i + 1)));
		}
		private int one(String s) { int w = textWidth(s); return icons ? w > 0 ? 20 + w : 18 : w; }
		@Override public int contentWidth(boolean p) {
			int m = 0;
			for (String s : lines(p)) m = beside ? m + one(s) + gap + 4 : Math.max(m, one(s));
			return beside ? Math.max(0, m - gap - 4) : m;
		}
		@Override public int contentHeight(boolean p) { return beside ? 18 : Math.max(1, lines(p).size()) * (18 + gap) - gap; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			int x = 0, y = 0, i = 0, from = icons ? 20 : 0;
			var effects = List.copyOf(effects());
			boolean off = System.currentTimeMillis() / 400 % 2 == 0;
			for (String s : lines(preview)) {
				MobEffectInstance e = i < effects.size() ? effects.get(i) : null;
				i++;
				int room = (beside ? one(s) : w) - from;
				if (e == null || !blink || !off || !e.endsWithin(200)) {
					int c = e == null ? textColor : effectColour && !rainbow ? 0xFF000000 | e.getEffect().value().getColor() : e.getEffect().value().isBeneficial() ? textColor : 0xFFFF8080;
					if (icons && e != null) g.blitSprite(RenderPipelines.GUI_TEXTURED, Gui.getMobEffectSprite(e.getEffect()), x, y, 18, 18);
					int cut = s.indexOf('\n');
					if (cut < 0) Ui.text(g, s, x + from + alignX(Ui.width(s), room), y + 5, c, shadow);
					else {
						String name = s.substring(0, cut), left = s.substring(cut + 1);
						Ui.text(g, name, x + from + alignX(Ui.width(name), room), y, c, shadow);
						Ui.text(g, left, x + from + alignX(Ui.width(left), room), y + 10, effectColour ? textColor : c, shadow);
					}
				}
				if (beside) x += one(s) + gap + 4; else y += 18 + gap;
			}
		}
		public boolean hideVanilla() { return hideVanilla; }
	}

	static String roman(int n) {
		String[] r = {"", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"};
		return n >= 0 && n < r.length ? r[n] : String.valueOf(n);
	}
}
