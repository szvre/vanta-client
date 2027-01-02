package com.vantaclient.hud.modules;

import com.vantaclient.hud.HudModule;
import com.vantaclient.hud.Setting;
import com.vantaclient.hud.Stats;
import com.vantaclient.hud.TextModule;
import com.vantaclient.util.Ui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Ping graph, compass, inventory, cooldowns and other extras. */
public final class MoreModules {
	private MoreModules() {}

	/** One bar per second: tall red bars are ping spikes, and gaps are answers that never came. */
	public static final class PingGraph extends HudModule {
		private int seconds = 60, barW = 1, good = 0xCC6CE3A0, bad = 0xFFFF5A5A;
		private float top = 200;
		private boolean numbers = true;
		public PingGraph() {
			super("pinggraph", "Ping graph", "Your ping every second. Tall red bars are ping spikes.", Category.INFO, false, 0.01f, 0.75f);
			ownSettings.add(new Setting.Num("seconds", "Seconds shown", 20, 120, 10, " s", () -> (float) seconds, v -> seconds = Math.round(v)));
			ownSettings.add(new Setting.Num("barW", "Bar width", 1, 4, 1, "px", () -> (float) barW, v -> barW = Math.round(v)));
			ownSettings.add(new Setting.Num("top", "Graph top", 50, 1000, 50, " ms", () -> top, v -> top = v));
			ownSettings.add(new Setting.Color("good", "Bar colour", () -> good, v -> good = v));
			ownSettings.add(new Setting.Color("bad", "Spike colour", () -> bad, v -> bad = v));
			ownSettings.add(new Setting.Bool("numbers", "Average and worst as numbers", () -> numbers, v -> numbers = v));
		}
		@Override public boolean visible() { return mc().getConnection() != null && !mc().hasSingleplayerServer(); }
		@Override public int contentWidth(boolean p) { return Math.max(60, seconds * barW); }
		@Override public int contentHeight(boolean p) { return numbers ? 38 : 27; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			Stats.wantPing = true;
			int n = 0, sum = 0, worst = 0;
			int[] v = new int[seconds];
			for (int i = 0; i < seconds; i++) {
				int ms = v[i] = preview && Stats.pingAgo(0) < 0 ? 32 + (i * 7) % 11 + (i % 23 == 4 ? 140 : 0) : Stats.pingAgo(i);
				if (ms >= 0) { n++; sum += ms; worst = Math.max(worst, ms); }
			}
			int avg = n == 0 ? 0 : sum / n, gh = numbers ? h - 11 : h;
			for (int i = 0; i < seconds; i++) {
				if (v[i] < 0) continue;
				int bh = Math.max(1, Math.min(gh, Math.round(v[i] / top * gh)));
				int x = w - (i + 1) * barW;
				g.fill(x, h - bh, x + barW, h, v[i] > Math.max(avg * 2, avg + 40) ? bad : good);
			}
			if (numbers) Ui.text(g, n == 0 ? "Measuring…" : avg + " ms · worst " + worst, 0, 0, textColor, shadow);
		}
	}

	public static final class Compass extends HudModule {
		private int width = 180;
		private boolean degrees = true;
		private static final String[] NAMES = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"};
		public Compass() {
			super("compass", "Compass", "A strip along the top with the direction you are facing.", Category.WORLD, false, 0.5f, 0.02f);
			ownSettings.add(new Setting.Num("width", "Width", 100, 320, 10, "px", () -> (float) width, v -> width = Math.round(v)));
			ownSettings.add(new Setting.Bool("degrees", "Show the angle", () -> degrees, v -> degrees = v));
		}
		@Override public int contentWidth(boolean p) { return width; }
		@Override public int contentHeight(boolean p) { return degrees ? 25 : 15; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			if (mc().player == null) return;
			float yaw = ((mc().player.getYRot() % 360) + 360) % 360, perDeg = w / 150f;
			for (int d = 0; d < 360; d += 15) {
				float off = ((d - yaw + 540) % 360) - 180;
				if (Math.abs(off) > 72) continue;
				int x = Math.round(w / 2f + off * perDeg);
				int a = Math.round(255 * Math.min(1, (75 - Math.abs(off)) / 30f));
				int base = textColor >>> 24;
				if (d % 45 == 0) {
					String s = NAMES[d / 45];
					int c = d % 90 == 0 ? textColor : labelColor;
					Ui.text(g, s, x - Ui.width(s) / 2, 0, Ui.alpha(c, a * base / 255), shadow);
					g.fill(x, 10, x + 1, 15, Ui.alpha(c, a * base / 255));
				} else g.fill(x, 11, x + 1, 14, Ui.alpha(textColor, a * base / 510));
			}
			g.fill(w / 2, 9, w / 2 + 1, 15, Ui.accent());
			if (degrees) {
				String s = Math.round(yaw + 180) % 360 + "°";
				Ui.text(g, s, (w - Ui.width(s)) / 2, 17, textColor, shadow);
			}
		}
	}

	/** Your 27 inventory slots without opening it. */
	public static final class Inventory extends HudModule {
		private static final int STEP = 18; // as close together as in the real inventory
		private boolean panel = true, hideEmpty = false; // off: just the items
		public Inventory() {
			super("inventory", "Inventory", "Your inventory on screen without opening it.", Category.PLAYER, false, 0.99f, 0.99f);
			background = false;
			ownSettings.add(new Setting.Bool("panel", "Slot boxes", () -> panel, v -> panel = v));
			ownSettings.add(new Setting.Bool("hideEmpty", "Hide when empty", () -> hideEmpty, v -> hideEmpty = v));
		}
		@Override protected boolean framed() { return !panel; }
		private ItemStack at(int i) { return mc().player == null ? ItemStack.EMPTY : mc().player.getInventory().getItem(9 + i); }
		@Override public boolean visible() {
			if (!hideEmpty) return true;
			for (int i = 0; i < 27; i++) if (!at(i).isEmpty()) return true;
			return false;
		}
		@Override public int contentWidth(boolean p) { return panel ? 162 : 9 * STEP - 2; }
		@Override public int contentHeight(boolean p) { return panel ? 54 : 3 * STEP - 2; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			// the three rows of boxes cut out of the game's own inventory picture (also a resource pack's), without the frame around them
			if (panel) g.blit(RenderPipelines.GUI_TEXTURED, AbstractContainerScreen.INVENTORY_LOCATION, 0, 0, 7f, 83f, 162, 54, 256, 256);
			int o = panel ? 1 : 0;
			for (int i = 0; i < 27; i++) {
				ItemStack s = at(i);
				if (s.isEmpty()) continue;
				int x = o + i % 9 * STEP, y = o + i / 9 * STEP;
				g.renderItem(s, x, y);
				g.renderItemDecorations(mc().font, s, x, y);
			}
		}
	}

	public static final class HeldCount extends HudModule {
		private boolean icon = true, stacks = false, name = false;
		public HeldCount() {
			super("heldcount", "Item counter", "How many of the item in your hand you have in total.", Category.PVP, false, 0.62f, 0.90f);
			ownSettings.add(new Setting.Bool("icon", "Show the item", () -> icon, v -> icon = v));
			ownSettings.add(new Setting.Bool("name", "Show its name", () -> name, v -> name = v));
			ownSettings.add(new Setting.Bool("stacks", "In stacks (2x64 + 10)", () -> stacks, v -> stacks = v));
		}
		private int count() {
			ItemStack h = mc().player.getMainHandItem();
			int n = 0;
			var inv = mc().player.getInventory();
			for (int i = 0; i < inv.getContainerSize(); i++) if (inv.getItem(i).is(h.getItem())) n += inv.getItem(i).getCount();
			return n;
		}
		private String text(boolean p) {
			if (mc().player == null || mc().player.getMainHandItem().isEmpty()) return (name ? "Ender Pearl " : "") + "64";
			ItemStack s = mc().player.getMainHandItem();
			int n = count(), max = s.getMaxStackSize();
			String t = stacks && max > 1 && n >= max ? n / max + "x" + max + (n % max > 0 ? " + " + n % max : "") : String.valueOf(n);
			return name ? s.getHoverName().getString() + " " + t : t;
		}
		@Override public boolean visible() { return mc().player != null && !mc().player.getMainHandItem().isEmpty() && !mc().player.getMainHandItem().isDamageableItem(); }
		@Override public int contentWidth(boolean p) { return (icon ? 19 : 0) + Ui.width(text(p)); }
		@Override public int contentHeight(boolean p) { return icon ? 16 : 8; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			ItemStack s = mc().player == null || mc().player.getMainHandItem().isEmpty() ? new ItemStack(Items.ENDER_PEARL) : mc().player.getMainHandItem();
			if (icon) g.renderItem(s, 0, 0);
			Ui.text(g, text(preview), icon ? 19 : 0, icon ? 5 : 0, textColor, shadow);
		}
	}

	/** Ender pearls, shields, wind charges...: everything in your hotbar that is recharging. */
	public static final class Cooldowns extends HudModule {
		private int bar = 0xFF7C8CFF;
		public Cooldowns() {
			super("cooldowns", "Item cooldowns", "Pearls, shields, wind charges and others while they recharge.", Category.PVP, false, 0.5f, 0.78f);
			ownSettings.add(new Setting.Color("bar", "Bar colour", () -> bar, v -> bar = v));
		}
		private List<ItemStack> active(boolean preview) {
			List<ItemStack> out = new ArrayList<>();
			if (mc().player != null) {
				var cd = mc().player.getCooldowns();
				for (int i = 0; i < 10; i++) {
					ItemStack s = i < 9 ? mc().player.getInventory().getItem(i) : mc().player.getItemBySlot(EquipmentSlot.OFFHAND);
					if (!s.isEmpty() && cd.isOnCooldown(s) && out.stream().noneMatch(o -> o.is(s.getItem()))) out.add(s);
				}
			}
			if (out.isEmpty() && preview) { out.add(new ItemStack(Items.ENDER_PEARL)); out.add(new ItemStack(Items.SHIELD)); }
			return out;
		}
		@Override public boolean visible() { return !active(false).isEmpty(); }
		@Override public int contentWidth(boolean p) { return Math.max(1, active(p).size()) * 20 - 4; }
		@Override public int contentHeight(boolean p) { return 20; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			int x = 0;
			for (ItemStack s : active(preview)) {
				float left = mc().player == null ? 0 : mc().player.getCooldowns().getCooldownPercent(s, 0);
				if (preview && left <= 0) left = 0.6f;
				g.renderItem(s, x, 0);
				g.fill(x, 18, x + 16, 20, 0x80000000);
				g.fill(x, 18, x + Math.round(16 * (1 - left)), 20, bar);
				x += 20;
			}
		}
	}

	/** Fills up while your next hit charges. */
	public static final class AttackBar extends HudModule {
		private int width = 60, thick = 3, bar = 0xFF7C8CFF, full = 0xFF4ADE80;
		private boolean hide = true;
		public AttackBar() {
			super("attackbar", "Attack charge", "Fills up until your next hit does full damage.", Category.PVP, false, 0.5f, 0.57f);
			ownSettings.add(new Setting.Num("width", "Width", 20, 180, 5, "px", () -> (float) width, v -> width = Math.round(v)));
			ownSettings.add(new Setting.Num("thick", "Height", 1, 12, 1, "px", () -> (float) thick, v -> thick = Math.round(v)));
			ownSettings.add(new Setting.Color("bar", "Charging colour", () -> bar, v -> bar = v));
			ownSettings.add(new Setting.Color("full", "Ready colour", () -> full, v -> full = v));
			ownSettings.add(new Setting.Bool("hide", "Hide when ready", () -> hide, v -> hide = v));
			padding = 1;
		}
		private float charge() { return mc().player == null ? 1 : mc().player.getAttackStrengthScale(0); }
		@Override public boolean visible() { return !hide || charge() < 1; }
		@Override public int contentWidth(boolean p) { return width; }
		@Override public int contentHeight(boolean p) { return thick; }
		@Override
		protected void renderContent(GuiGraphics g, int w, int h, boolean preview) {
			float c = preview && charge() >= 1 ? 0.7f : charge();
			g.fill(0, 0, Math.round(w * c), h, c >= 1 ? full : bar);
		}
	}

	public static final class LowDurability extends TextModule {
		private int limit = 10;
		public LowDurability() {
			super("lowdurability", "Durability warning", "Tells you when armour or the item in your hand is about to break.", Category.PVP, false, 0.5f, 0.3f);
			textColor = 0xFFFF6B6B;
			ownSettings.add(new Setting.Num("limit", "Warn below", 2, 50, 1, "%", () -> (float) limit, v -> limit = Math.round(v)));
		}
		@Override protected String label() { return "Almost broken:"; }
		@Override protected String sample() { return "Diamond Chestplate 8%"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			ItemStack worst = null;
			int low = limit + 1;
			for (EquipmentSlot s : new EquipmentSlot[]{EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND, EquipmentSlot.OFFHAND}) {
				ItemStack st = mc().player.getItemBySlot(s);
				if (st.isEmpty() || !st.isDamageableItem()) continue;
				int left = (st.getMaxDamage() - st.getDamageValue()) * 100 / Math.max(1, st.getMaxDamage());
				if (left < low) { low = left; worst = st; }
			}
			return worst == null ? null : worst.getHoverName().getString() + " " + low + "%";
		}
	}

	public static final class Movement extends TextModule {
		public Movement() { super("movement", "Movement", "Shows when you are sprinting, sneaking, swimming or flying.", Category.PLAYER, false, 0.01f, 0.67f); format = "{value}"; }
		@Override protected String label() { return "Moving"; }
		@Override protected String sample() { return "Sprinting"; }
		@Override protected String value() {
			var p = mc().player;
			if (p == null) return null;
			if (p.isFallFlying()) return "Gliding";
			if (p.getAbilities().flying) return p.isSprinting() ? "Flying fast" : "Flying";
			if (p.isSwimming()) return "Swimming";
			if (p.isShiftKeyDown()) return "Sneaking";
			return p.isSprinting() ? "Sprinting" : null;
		}
	}

	public static final class LookingAt extends TextModule {
		public LookingAt() { super("lookingat", "Looking at", "The block or creature you are looking at.", Category.WORLD, false, 0.5f, 0.21f); format = "{value}"; }
		@Override protected String label() { return "Looking at"; }
		@Override protected String sample() { return "Grass Block"; }
		@Override protected String value() {
			HitResult h = mc().hitResult;
			if (h instanceof EntityHitResult e) return e.getEntity().getDisplayName().getString();
			if (h instanceof BlockHitResult b && h.getType() == HitResult.Type.BLOCK && mc().level != null)
				return mc().level.getBlockState(b.getBlockPos()).getBlock().getName().getString();
			return null;
		}
	}

	public static final class Players extends TextModule {
		public Players() { super("players", "Players online", "How many players are in the tab list.", Category.INFO, false, 0.01f, 0.61f); }
		@Override protected String label() { return "Players"; }
		@Override protected String sample() { return "24"; }
		@Override protected String value() { return mc().getConnection() == null ? null : String.valueOf(mc().getConnection().getListedOnlinePlayers().size()); }
	}

	public static final class Experience extends TextModule {
		private boolean percent = true;
		public Experience() {
			super("experience", "Experience", "Your level and how far you are to the next one.", Category.PLAYER, false, 0.5f, 0.84f);
			ownSettings.add(new Setting.Bool("percent", "Show the percent", () -> percent, v -> percent = v));
		}
		@Override protected String label() { return "Level"; }
		@Override protected String sample() { return "30 (75%)"; }
		@Override protected String value() {
			var p = mc().player;
			return p == null ? null : !percent ? String.valueOf(p.experienceLevel) : String.format(Locale.ROOT, "%d (%.0f%%)", p.experienceLevel, p.experienceProgress * 100);
		}
	}

	public static final class Angles extends TextModule {
		private int decimals = 1;
		private boolean below = false;
		public Angles() {
			super("angles", "Look angles", "Your exact yaw and pitch.", Category.WORLD, false, 0.99f, 0.25f);
			ownSettings.add(new Setting.Num("decimals", "Decimals", 0, 3, 1, "", () -> (float) decimals, v -> decimals = Math.round(v)));
			ownSettings.add(new Setting.Bool("below", "Below each other", () -> below, v -> below = v));
		}
		@Override protected String label() { return below && !format.contains("{line}") ? "" : "Yaw / pitch"; }
		@Override protected String sample() { return "-90.0 / 12.5"; }
		@Override protected String value() {
			var p = mc().player;
			return p == null ? null : String.format(Locale.ROOT, below ? LABEL + "Yaw " + VALUE + "%." + decimals + "f\n" + LABEL + "Pitch " + VALUE + "%." + decimals + "f" : "%." + decimals + "f / %." + decimals + "f", net.minecraft.util.Mth.wrapDegrees(p.getYRot()), p.getXRot());
		}
	}

	public static final class Pack extends TextModule {
		public Pack() { super("pack", "Resource pack", "The name of the resource pack you are using.", Category.MISC, false, 0.99f, 0.31f); }
		@Override protected String label() { return "Pack"; }
		@Override protected String sample() { return "Faithful 32x"; }
		@Override protected String value() {
			String name = null;
			for (var p : mc().getResourcePackRepository().getSelectedPacks()) if (p.getId().startsWith("file/")) name = p.getTitle().getString();
			return name == null ? "Minecraft's own" : name.replace(".zip", "");
		}
	}
}
