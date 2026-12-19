package com.vantaclient.hud.modules;

import com.vantaclient.hud.Hud;
import com.vantaclient.hud.Setting;
import com.vantaclient.hud.TextModule;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.phys.Vec3;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** The simple one-line modules. Every value is read live from the game; nothing is simulated. */
public final class InfoModules {
	private InfoModules() {}

	public static final class Fps extends TextModule {
		public Fps() { super("fps", "FPS", "Frames per second, from Minecraft's own counter.", Category.INFO, true, 0.01f, 0.01f); }
		@Override protected String label() { return "FPS"; }
		@Override protected String value() { return String.valueOf(mc().getFps()); }
	}

	public static final class FrameTime extends TextModule {
		public FrameTime() { super("frametime", "Frame time", "Average time per frame (lower and steadier is smoother).", Category.INFO, false, 0.16f, 0.01f); }
		@Override protected String label() { return "Frame"; }
		@Override protected String value() { return String.format(Locale.ROOT, "%.1f ms", Hud.frameMs()); }
	}

	public static final class Ping extends TextModule {
		public Ping() { super("ping", "Ping", "Your round-trip time to the server, measured every second.", Category.INFO, true, 0.01f, 0.07f); }
		@Override protected String label() { return "Ping"; }
		@Override protected String sample() { return "24 ms"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.getConnection() == null) return null;
			if (mc.hasSingleplayerServer() && mc.getSingleplayerServer() != null && !mc.getSingleplayerServer().isPublished()) return "local";
			com.vantaclient.hud.Stats.wantPing = true;
			int live = com.vantaclient.hud.Stats.livePing();
			if (live >= 0) return live + " ms";
			// no answer yet (or the server ignores ping requests): the player-list value, if it has one
			PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
			return info == null || info.getLatency() <= 0 ? "…" : info.getLatency() + " ms";
		}
	}

	public static final class Coords extends TextModule {
		private int decimals = 0;
		private boolean showNether = false;
		public Coords() {
			super("coords", "Coordinates", "Your X, Y, Z position.", Category.WORLD, true, 0.01f, 0.13f);
			ownSettings.add(new Setting.Num("decimals", "Decimals", 0, 3, 1, "", () -> (float) decimals, v -> decimals = Math.round(v)));
			ownSettings.add(new Setting.Bool("nether", "Show matching Nether/Overworld position", () -> showNether, v -> showNether = v));
		}
		@Override protected String label() { return "XYZ"; }
		@Override protected String sample() { return "128 64 -256"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			Vec3 p = mc().player.position();
			String f = "%." + decimals + "f";
			String s = String.format(Locale.ROOT, f + " " + f + " " + f, p.x, p.y, p.z);
			if (showNether && mc().level != null) {
				boolean nether = mc().level.dimension().identifier().getPath().equals("the_nether");
				double k = nether ? 8 : 1 / 8.0;
				s += String.format(Locale.ROOT, "  (%s %.0f %.0f)", nether ? "OW" : "Nether", p.x * k, p.z * k);
			}
			return s;
		}
	}

	public static final class Direction extends TextModule {
		public Direction() { super("direction", "Direction", "The way you are facing, with yaw.", Category.WORLD, true, 0.01f, 0.19f); }
		@Override protected String label() { return "Facing"; }
		@Override protected String sample() { return "North (-Z) 180°"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			float yaw = ((mc().player.getYRot() % 360) + 360) % 360;
			String[] names = {"South (+Z)", "South-west", "West (-X)", "North-west", "North (-Z)", "North-east", "East (+X)", "South-east"};
			int i = Math.round(yaw / 45f) % 8;
			return names[i] + " " + Math.round(yaw) + "°";
		}
	}

	public static final class Speed extends TextModule {
		private boolean vertical = false;
		public Speed() {
			super("speed", "Speed", "How fast you are moving, in blocks per second.", Category.PLAYER, false, 0.01f, 0.25f);
			ownSettings.add(new Setting.Bool("vertical", "Include vertical speed", () -> vertical, v -> vertical = v));
		}
		@Override protected String label() { return "Speed"; }
		@Override protected String sample() { return "5.61 b/s"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			Entity e = mc().player.getRootVehicle();
			Vec3 d = e.getDeltaMovement();
			double v = vertical ? d.length() : Math.sqrt(d.x * d.x + d.z * d.z);
			return String.format(Locale.ROOT, "%.2f b/s", v * 20);
		}
	}

	public static final class Biome extends TextModule {
		public Biome() { super("biome", "Biome", "The biome you are standing in.", Category.WORLD, false, 0.01f, 0.31f); }
		@Override protected String label() { return "Biome"; }
		@Override protected String sample() { return "Plains"; }
		@Override protected String value() {
			if (mc().player == null || mc().level == null) return null;
			BlockPos pos = mc().player.blockPosition();
			return mc().level.getBiome(pos).unwrapKey().map(k -> pretty(k.identifier().getPath())).orElse("Unknown");
		}
	}

	public static final class Clock extends TextModule {
		private boolean h24 = true;
		private boolean seconds = false;
		public Clock() {
			super("clock", "Clock", "The real time on your PC.", Category.TIME, false, 0.99f, 0.01f);
			ownSettings.add(new Setting.Bool("h24", "24-hour clock", () -> h24, v -> h24 = v));
			ownSettings.add(new Setting.Bool("seconds", "Show seconds", () -> seconds, v -> seconds = v));
		}
		@Override protected String label() { return "Time"; }
		@Override protected String value() {
			String p = (h24 ? "HH:mm" : "h:mm") + (seconds ? ":ss" : "") + (h24 ? "" : " a");
			return LocalTime.now().format(DateTimeFormatter.ofPattern(p, Locale.ROOT));
		}
	}

	public static final class GameTime extends TextModule {
		public GameTime() { super("daytime", "Day & time", "In-game day number and time of day.", Category.TIME, false, 0.99f, 0.07f); }
		@Override protected String label() { return "Day"; }
		@Override protected String sample() { return "12, 08:30"; }
		@Override protected String value() {
			if (mc().level == null) return null;
			long t = mc().level.getDayTime();
			long day = t / 24000 + 1;
			long tod = (t + 6000) % 24000; // 0 = midnight
			return String.format(Locale.ROOT, "%d, %02d:%02d", day, tod / 1000, (tod % 1000) * 60 / 1000);
		}
	}

	public static final class SessionTimer extends TextModule {
		public SessionTimer() { super("session", "Session timer", "How long you have been in this world or server.", Category.TIME, false, 0.99f, 0.13f); }
		@Override protected String label() { return "Session"; }
		@Override protected String sample() { return "0:42:10"; }
		@Override protected String value() { return mc().level == null ? null : Hud.formatDuration(Hud.sessionMillis()); }
	}

	public static final class Stopwatch extends TextModule {
		private long startedAt = -1;
		private long accumulated = 0;
		public Stopwatch() {
			super("stopwatch", "Stopwatch", "Start, pause and reset it from its settings or with its hotkey.", Category.TIME, false, 0.99f, 0.19f);
			ownSettings.add(new Setting.Action("toggle", "Start / pause", this::toggle));
			ownSettings.add(new Setting.Action("reset", "Reset", this::reset));
		}
		public void toggle() {
			if (startedAt >= 0) { accumulated += System.currentTimeMillis() - startedAt; startedAt = -1; }
			else startedAt = System.currentTimeMillis();
		}
		public void reset() { startedAt = startedAt >= 0 ? System.currentTimeMillis() : -1; accumulated = 0; }
		@Override protected String label() { return startedAt >= 0 ? "Stopwatch" : "Stopwatch ⏸"; }
		@Override protected String value() {
			long ms = accumulated + (startedAt >= 0 ? System.currentTimeMillis() - startedAt : 0);
			return String.format(Locale.ROOT, "%s.%d", Hud.formatDuration(ms), (ms / 100) % 10);
		}
	}

	public static final class Memory extends TextModule {
		public Memory() { super("memory", "Memory", "Java heap used by Minecraft out of the maximum.", Category.INFO, false, 0.01f, 0.37f); }
		@Override protected String label() { return "RAM"; }
		@Override protected String value() {
			Runtime r = Runtime.getRuntime();
			long used = (r.totalMemory() - r.freeMemory()) >> 20;
			long max = r.maxMemory() >> 20;
			return String.format(Locale.ROOT, "%d%% %d/%d MB", used * 100 / Math.max(1, max), used, max);
		}
	}

	public static final class Server extends TextModule {
		public Server() { super("server", "Server address", "The server you are connected to.", Category.INFO, false, 0.01f, 0.49f); }
		@Override protected String label() { return "Server"; }
		@Override protected String sample() { return "play.example.net"; }
		@Override protected String value() {
			if (mc().level == null) return null;
			if (mc().hasSingleplayerServer()) return "Singleplayer";
			ServerData d = mc().getCurrentServer();
			return d == null ? null : d.ip;
		}
	}

	public static final class Health extends TextModule {
		private boolean absorption = true;
		public Health() {
			super("health", "Health", "Your health in hearts' half-points, with absorption.", Category.PLAYER, false, 0.01f, 0.55f);
			textColor = 0xFFFF6B6B;
			ownSettings.add(new Setting.Bool("absorption", "Include absorption", () -> absorption, v -> absorption = v));
		}
		@Override protected String label() { return "❤"; }
		@Override protected String sample() { return "20 / 20"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			float h = mc().player.getHealth();
			float a = absorption ? mc().player.getAbsorptionAmount() : 0;
			return String.format(Locale.ROOT, "%.0f%s / %.0f", h, a > 0 ? String.format(Locale.ROOT, " (+%.0f)", a) : "", mc().player.getMaxHealth());
		}
	}

	public static final class Hunger extends TextModule {
		private boolean saturation = true;
		public Hunger() {
			super("hunger", "Hunger", "Food level, and saturation (the hidden buffer that drains first).", Category.PLAYER, false, 0.01f, 0.61f);
			textColor = 0xFFE8B86B;
			ownSettings.add(new Setting.Bool("saturation", "Show saturation", () -> saturation, v -> saturation = v));
		}
		@Override protected String label() { return "Food"; }
		@Override protected String sample() { return "18 (5.2)"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			var f = mc().player.getFoodData();
			return saturation ? String.format(Locale.ROOT, "%d (%.1f)", f.getFoodLevel(), f.getSaturationLevel()) : String.valueOf(f.getFoodLevel());
		}
	}

	public static final class Target extends TextModule {
		public Target() { super("target", "Entity info", "Name and health of the entity under your crosshair.", Category.PVP, false, 0.5f, 0.62f); }
		@Override protected String label() { return "Target"; }
		@Override protected String sample() { return "Zombie 20/20"; }
		@Override protected String value() {
			Entity e = mc().crosshairPickEntity;
			if (e == null) return null;
			String n = e.getDisplayName().getString();
			if (e instanceof LivingEntity l) return String.format(Locale.ROOT, "%s %.0f/%.0f", n, l.getHealth(), l.getMaxHealth());
			return n;
		}
	}

	public static final class CustomText extends TextModule {
		private String text = "Vanta Client";
		public CustomText() {
			super("text", "Custom text", "Any text you like.", Category.MISC, false, 0.5f, 0.02f);
			showLabel = false;
			ownSettings.add(new Setting.Text("text", "Text", 64, () -> text, v -> text = v));
		}
		@Override protected boolean hasLabel() { return false; }
		@Override protected String label() { return ""; }
		@Override protected String value() { return text.isEmpty() ? null : text; }
		@Override protected String sample() { return text.isEmpty() ? "Custom text" : text; }
	}

	public static final class Tps extends TextModule {
		public Tps() { super("tps", "Server TPS", "Server ticks per second, measured from the server's time updates (20 = no lag).", Category.INFO, false, 0.5f, 0.06f); }
		@Override protected String label() { return "TPS"; }
		@Override protected String sample() { return "20.0"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			double t = com.vantaclient.hud.Stats.tps();
			return t < 0 ? "…" : String.format(Locale.ROOT, "%.1f", t);
		}
	}

	public static final class Reach extends TextModule {
		public Reach() { super("reach", "Reach", "Distance of your last hit, eye to hitbox (hides after 5 s).", Category.PVP, false, 0.5f, 0.55f); }
		@Override protected String label() { return "Reach"; }
		@Override protected String sample() { return "2.84"; }
		@Override protected String value() {
			double r = com.vantaclient.hud.Stats.reach();
			if (r < 0 || com.vantaclient.hud.Stats.reachAge() > 5000) return null;
			return String.format(Locale.ROOT, "%.2f", r);
		}
	}

	public static final class Combo extends TextModule {
		public Combo() { super("combo", "Combo", "Hits in a row without taking damage.", Category.PVP, false, 0.5f, 0.5f); }
		@Override protected String label() { return "Combo"; }
		@Override protected String sample() { return "3"; }
		@Override protected String value() {
			int c = com.vantaclient.hud.Stats.combo();
			return c < 2 ? null : String.valueOf(c);
		}
	}

	public static final class Light extends TextModule {
		public Light() { super("light", "Light level", "Block light where you stand (mobs spawn at 0).", Category.WORLD, false, 0.5f, 0.11f); }
		@Override protected String label() { return "Light"; }
		@Override protected String sample() { return "12"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.level == null) return null;
			BlockPos pos = mc.player.blockPosition();
			return mc.level.getBrightness(net.minecraft.world.level.LightLayer.BLOCK, pos) + " (sky " + mc.level.getBrightness(net.minecraft.world.level.LightLayer.SKY, pos) + ")";
		}
	}

	/** Counts an item across your whole inventory. */
	static abstract class Count extends TextModule {
		Count(String id, String name, String desc, float y) { super(id, name, desc, Category.PVP, false, 0.99f, y); }
		protected abstract boolean match(net.minecraft.world.item.ItemStack s);
		@Override protected String sample() { return "16"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			int n = 0;
			var inv = mc().player.getInventory();
			for (int i = 0; i < inv.getContainerSize(); i++) {
				var st = inv.getItem(i);
				if (!st.isEmpty() && match(st)) n += st.getCount();
			}
			return String.valueOf(n);
		}
	}

	public static final class Arrows extends Count {
		public Arrows() { super("arrows", "Arrows", "Arrows in your inventory (all kinds).", 0.62f); }
		@Override protected String label() { return "Arrows"; }
		@Override protected boolean match(net.minecraft.world.item.ItemStack s) { return s.getItem() instanceof net.minecraft.world.item.ArrowItem; }
	}

	public static final class Totems extends Count {
		public Totems() { super("totems", "Totems", "Totems of Undying in your inventory.", 0.68f); }
		@Override protected String label() { return "Totems"; }
		@Override protected boolean match(net.minecraft.world.item.ItemStack s) { return s.is(net.minecraft.world.item.Items.TOTEM_OF_UNDYING); }
	}

	public static final class Dimension extends TextModule {
		public Dimension() { super("dimension", "Dimension", "Overworld, Nether or End, with the matching coordinates in the other.", Category.WORLD, false, 0.5f, 0.16f); }
		@Override protected String label() { return "In"; }
		@Override protected String sample() { return "Overworld · Nether 117 -185"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.level == null) return null;
			var key = mc.level.dimension();
			double x = mc.player.getX(), z = mc.player.getZ();
			if (key == net.minecraft.world.level.Level.NETHER) return String.format(Locale.ROOT, "Nether · Overworld %d %d", (int) Math.floor(x * 8), (int) Math.floor(z * 8));
			if (key == net.minecraft.world.level.Level.END) return "The End";
			if (key == net.minecraft.world.level.Level.OVERWORLD) return String.format(Locale.ROOT, "Overworld · Nether %d %d", (int) Math.floor(x / 8), (int) Math.floor(z / 8));
			return pretty(key.identifier().getPath());
		}
	}

	static String pretty(String id) {
		StringBuilder b = new StringBuilder();
		for (String part : id.split("_")) {
			if (part.isEmpty()) continue;
			if (b.length() > 0) b.append(' ');
			b.append(Character.toUpperCase(part.charAt(0))).append(part.substring(1));
		}
		return b.toString();
	}
}
