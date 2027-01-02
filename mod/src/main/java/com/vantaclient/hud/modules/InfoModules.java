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
import java.util.List;
import java.util.Locale;

/** The simple one-line modules. Every value is read live from the game; nothing is simulated. */
public final class InfoModules {
	private InfoModules() {}

	/** "Colour by value": one colour each for good, middling and bad numbers. */
	static final class Grade {
		private boolean on;
		private float good, bad;
		private int goodC = 0xFF4ADE80, midC = 0xFFFACC15, badC = 0xFFFF5A5A;
		double now = Double.NaN; // the number on screen
		Grade(List<Setting<?>> to, String unit, float max, float step, float good, float bad) {
			this.good = good;
			this.bad = bad;
			to.add(new Setting.Bool("byValue", "Colour by value", () -> on, v -> on = v));
			to.add(new Setting.Num("goodAt", "Good from", 0, max, step, unit, () -> this.good, v -> this.good = v).when(() -> on));
			to.add(new Setting.Num("badAt", "Bad from", 0, max, step, unit, () -> this.bad, v -> this.bad = v).when(() -> on));
			to.add(new Setting.Color("goodColor", "Good colour", () -> goodC, v -> goodC = v).when(() -> on));
			to.add(new Setting.Color("midColor", "Middle colour", () -> midC, v -> midC = v).when(() -> on));
			to.add(new Setting.Color("badColor", "Bad colour", () -> badC, v -> badC = v).when(() -> on));
		}
		int colour(int normal) {
			if (!on || Double.isNaN(now)) return normal;
			boolean high = good >= bad; // whether more is better
			if (high ? now >= good : now <= good) return goodC;
			return (high ? now <= bad : now >= bad) ? badC : midC;
		}
	}

	public static final class Fps extends TextModule {
		public Fps() { super("fps", "FPS", "Frames per second, from Minecraft's own counter.", Category.INFO, true, 0.01f, 0.01f); }
		private final Grade grade = new Grade(ownSettings, "", 400, 5, 120, 45);
		@Override protected int valueColor() { return grade.colour(textColor); }
		@Override protected String label() { return "FPS"; }
		@Override protected String value() { grade.now = mc().getFps(); return String.valueOf(mc().getFps()); }
	}

	public static final class FrameTime extends TextModule {
		public FrameTime() { super("frametime", "Frame time", "Average time per frame (lower and steadier is smoother).", Category.INFO, false, 0.16f, 0.01f); }
		private final Grade grade = new Grade(ownSettings, " ms", 60, 1, 8, 22);
		@Override protected int valueColor() { return grade.colour(textColor); }
		@Override protected String label() { return "Frame"; }
		@Override protected String value() { grade.now = Hud.frameMs(); return String.format(Locale.ROOT, "%.1f ms", Hud.frameMs()); }
	}

	public static final class Ping extends TextModule {
		private int above = 0;
		private boolean unit = true;
		private final Grade grade = new Grade(ownSettings, " ms", 500, 10, 60, 150);
		public Ping() {
			super("ping", "Ping", "Your round-trip time to the server, measured every second.", Category.INFO, true, 0.01f, 0.07f);
			ownSettings.add(new Setting.Bool("unit", "Show \"ms\"", () -> unit, v -> unit = v));
			ownSettings.add(new Setting.Num("above", "Hide below", 0, 300, 10, " ms", () -> (float) above, v -> above = Math.round(v)));
		}
		@Override protected int valueColor() { return grade.colour(textColor); }
		private String show(int ms) {
			grade.now = ms;
			return ms < above ? null : ms + (unit ? " ms" : "");
		}
		@Override protected String label() { return "Ping"; }
		@Override protected String sample() { return "24 ms"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.getConnection() == null) return null;
			if (mc.hasSingleplayerServer() && mc.getSingleplayerServer() != null && !mc.getSingleplayerServer().isPublished()) return "local";
			com.vantaclient.hud.Stats.wantPing = true;
			int live = com.vantaclient.hud.Stats.livePing();
			if (live >= 0) return show(live);
			grade.now = Double.NaN;
			// no answer yet (or the server ignores ping requests): the player-list value, if it has one
			PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
			return info == null || info.getLatency() <= 0 ? "…" : show(info.getLatency());
		}
	}

	public static final class Coords extends TextModule {
		private int decimals = 0;
		private boolean showNether = false;
		private boolean vertical = false, letters = false, facing = false, angles = false, colours = false;
		private final boolean[] show = {true, true, true};
		private final int[] axis = {0xFFFF6B6B, 0xFF4ADE80, 0xFF60A5FA};
		private int between = 0;
		private static final String[] NAMES = {"X", "Y", "Z"}, GAPS = {" ", ", ", " / ", " | "};
		public Coords() {
			super("coords", "Coordinates", "Your X, Y, Z position.", Category.WORLD, true, 0.01f, 0.13f);
			ownSettings.add(new Setting.Choice("layout", "Layout", new String[]{"Side by side", "Below each other"}, () -> vertical ? 1 : 0, v -> { vertical = v == 1; letters = vertical; }));
			ownSettings.add(new Setting.Bool("letters", "X, Y, Z in front of the numbers", () -> letters, v -> letters = v));
			for (int i = 0; i < 3; i++) {
				int n = i;
				ownSettings.add(new Setting.Bool("show" + NAMES[n], "Show " + NAMES[n], () -> show[n], v -> show[n] = v));
			}
			ownSettings.add(new Setting.Choice("between", "Between the numbers", new String[]{"Space", "Comma", "Slash", "Line"}, () -> between, v -> between = v).when(() -> !vertical));
			ownSettings.add(new Setting.Num("decimals", "Decimals", 0, 3, 1, "", () -> (float) decimals, v -> decimals = Math.round(v)));
			ownSettings.add(new Setting.Bool("nether", "Show matching Nether/Overworld position", () -> showNether, v -> showNether = v));
			ownSettings.add(new Setting.Bool("facing", "Show the way you are facing", () -> facing, v -> facing = v));
			ownSettings.add(new Setting.Bool("angles", "Show yaw and pitch", () -> angles, v -> angles = v));
			ownSettings.add(new Setting.Bool("axisColours", "A colour for each axis", () -> colours, v -> colours = v));
			for (int i = 0; i < 3; i++) {
				int n = i;
				ownSettings.add(new Setting.Color("colour" + NAMES[n], NAMES[n] + " colour", () -> axis[n], v -> axis[n] = v).when(() -> colours));
			}
		}
		@Override protected int partColor(int i) { return axis[i]; }
		/** Left out where every number has its letter, except as a title above them. */
		@Override protected String label() { return (letters || vertical) && !format.contains("{line}") ? "" : "XYZ"; }
		@Override protected String sample() { return text(128, 64, -256, 180, 12, 16L, -32L, "Nether"); }
		private String text(double x, double y, double z, float yaw, float pitch, Long otherX, Long otherZ, String other) {
			double[] p = {x, y, z};
			StringBuilder b = new StringBuilder();
			boolean none = !show[0] && !show[1] && !show[2];
			for (int i = 0; i < 3; i++) {
				if (!show[i] && !none) continue;
				if (b.length() > 0) b.append(VALUE).append(vertical ? "\n" : GAPS[between]);
				String colour = colours ? COLOUR + i : VALUE;
				if (letters) b.append(colours ? colour : LABEL).append(NAMES[i]).append(' ');
				b.append(colour).append(String.format(Locale.ROOT, "%." + decimals + "f", p[i]));
			}
			b.append(VALUE);
			if (other != null) {
				if (vertical) b.append("\n").append(LABEL).append(other).append(' ').append(VALUE).append(otherX).append(' ').append(otherZ);
				else b.append("  (").append(other).append(' ').append(otherX).append(' ').append(otherZ).append(')');
			}
			if (facing) b.append(vertical ? "\n" : "  ").append(Direction.NAMES[Math.round(yaw / 45f) % 8]);
			if (angles) b.append(vertical ? "\n" : "  ").append(String.format(Locale.ROOT, "%.1f / %.1f", net.minecraft.util.Mth.wrapDegrees(yaw), pitch));
			return b.toString();
		}
		@Override protected String value() {
			if (mc().player == null) return null;
			Vec3 p = mc().player.position();
			float yaw = ((mc().player.getYRot() % 360) + 360) % 360, pitch = mc().player.getXRot();
			if (!showNether || mc().level == null) return text(p.x, p.y, p.z, yaw, pitch, null, null, null);
			boolean nether = mc().level.dimension().identifier().getPath().equals("the_nether");
			double k = nether ? 8 : 1 / 8.0;
			return text(p.x, p.y, p.z, yaw, pitch, Math.round(p.x * k), Math.round(p.z * k), nether ? "OW" : "Nether");
		}
	}

	public static final class Direction extends TextModule {
		static final String[] NAMES = {"South", "South-west", "West", "North-west", "North", "North-east", "East", "South-east"};
		private static final String[] SHORT = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"}, AXES = {"+Z", "-X +Z", "-X", "-X -Z", "-Z", "+X -Z", "+X", "+X +Z"};
		private boolean letters = false, between = true, axis = true, degrees = true, below = false;
		public Direction() {
			super("direction", "Direction", "The way you are facing, with yaw.", Category.WORLD, true, 0.01f, 0.19f);
			ownSettings.add(new Setting.Bool("letters", "Short (N instead of North)", () -> letters, v -> letters = v));
			ownSettings.add(new Setting.Bool("between", "Also north-east, south-west…", () -> between, v -> between = v));
			ownSettings.add(new Setting.Bool("axis", "Show the axis (+X, -Z)", () -> axis, v -> axis = v));
			ownSettings.add(new Setting.Bool("degrees", "Show the angle", () -> degrees, v -> degrees = v));
			ownSettings.add(new Setting.Bool("below", "Below each other", () -> below, v -> below = v));
		}
		@Override protected String label() { return "Facing"; }
		@Override protected String sample() { return "North (-Z) 180°"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			float yaw = ((mc().player.getYRot() % 360) + 360) % 360;
			int i = between ? Math.round(yaw / 45f) % 8 : Math.round(yaw / 90f) % 4 * 2;
			String gap = below ? "\n" : " ";
			return (letters ? SHORT : NAMES)[i] + (!axis || i % 2 != 0 ? "" : below ? gap + AXES[i] : gap + "(" + AXES[i] + ")") + (degrees ? gap + Math.round(yaw) + "°" : "");
		}
	}

	public static final class Speed extends TextModule {
		private boolean vertical = false;
		private int unit = 0, decimals = 2;
		private static final String[] UNITS = {"b/s", "km/h", "mph", "b/tick"};
		private static final double[] PER_TICK = {20, 72, 44.7387, 1};
		public Speed() {
			super("speed", "Speed", "How fast you are moving, in blocks per second.", Category.PLAYER, false, 0.01f, 0.25f);
			ownSettings.add(new Setting.Choice("unit", "Unit", new String[]{"Blocks per second", "km/h", "mph", "Blocks per tick"}, () -> unit, v -> unit = v));
			ownSettings.add(new Setting.Num("decimals", "Decimals", 0, 3, 1, "", () -> (float) decimals, v -> decimals = Math.round(v)));
			ownSettings.add(new Setting.Bool("vertical", "Include vertical speed", () -> vertical, v -> vertical = v));
		}
		@Override protected String label() { return "Speed"; }
		@Override protected String sample() { return "5.61 b/s"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			Entity e = mc().player.getRootVehicle();
			Vec3 d = e.getDeltaMovement();
			double v = vertical ? d.length() : Math.sqrt(d.x * d.x + d.z * d.z);
			return String.format(Locale.ROOT, "%." + decimals + "f %s", v * PER_TICK[unit], UNITS[unit]);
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
		private int date = 0;
		private static final String[] DATES = {"", "EEE d MMM", "dd/MM/yyyy", "yyyy-MM-dd"};
		public Clock() {
			super("clock", "Clock", "The real time on your PC.", Category.TIME, false, 0.99f, 0.01f);
			ownSettings.add(new Setting.Bool("h24", "24-hour clock", () -> h24, v -> h24 = v));
			ownSettings.add(new Setting.Bool("seconds", "Show seconds", () -> seconds, v -> seconds = v));
			ownSettings.add(new Setting.Choice("date", "Date", new String[]{"Hidden", "Sat 2 Jan", "Day/month/year", "Year-month-day"}, () -> date, v -> date = v));
		}
		@Override protected String label() { return "Time"; }
		@Override protected String value() {
			String p = (date == 0 ? "" : DATES[date] + "  ") + (h24 ? "HH:mm" : "h:mm") + (seconds ? ":ss" : "") + (h24 ? "" : " a");
			return java.time.LocalDateTime.now().format(DateTimeFormatter.ofPattern(p, Locale.ROOT));
		}
	}

	public static final class GameTime extends TextModule {
		private boolean day = true, h24 = true;
		public GameTime() {
			super("daytime", "Day & time", "In-game day number and time of day.", Category.TIME, false, 0.99f, 0.07f);
			ownSettings.add(new Setting.Bool("day", "Show the day", () -> day, v -> day = v));
			ownSettings.add(new Setting.Bool("h24", "24-hour clock", () -> h24, v -> h24 = v));
		}
		@Override protected String label() { return day ? "Day" : "Time"; }
		@Override protected String sample() { return "12, 08:30"; }
		@Override protected String value() {
			if (mc().level == null) return null;
			long t = mc().level.getDayTime();
			long day = t / 24000 + 1;
			long tod = (t + 6000) % 24000; // 0 = midnight
			long hour = tod / 1000, min = (tod % 1000) * 60 / 1000;
			String time = h24 ? String.format(Locale.ROOT, "%02d:%02d", hour, min) : String.format(Locale.ROOT, "%d:%02d %s", (hour + 11) % 12 + 1, min, hour < 12 ? "AM" : "PM");
			return this.day ? day + ", " + time : time;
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
		private int show = 0;
		private final Grade grade = new Grade(ownSettings, "%", 100, 5, 60, 90);
		public Memory() {
			super("memory", "Memory", "Java heap used by Minecraft out of the maximum.", Category.INFO, false, 0.01f, 0.37f);
			ownSettings.add(new Setting.Choice("show", "Show", new String[]{"Percent and MB", "Percent", "MB", "GB"}, () -> show, v -> show = v));
		}
		@Override protected int valueColor() { return grade.colour(textColor); }
		@Override protected String label() { return "RAM"; }
		@Override protected String value() {
			Runtime r = Runtime.getRuntime();
			long used = (r.totalMemory() - r.freeMemory()) >> 20;
			long max = r.maxMemory() >> 20;
			long percent = used * 100 / Math.max(1, max);
			grade.now = percent;
			return switch (show) {
				case 1 -> percent + "%";
				case 2 -> used + "/" + max + " MB";
				case 3 -> String.format(Locale.ROOT, "%.1f/%.1f GB", used / 1024.0, max / 1024.0);
				default -> String.format(Locale.ROOT, "%d%% %d/%d MB", percent, used, max);
			};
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
		private boolean absorption = true, max = true;
		private int show = 0;
		public Health() {
			super("health", "Health", "Your health in hearts' half-points, with absorption.", Category.PLAYER, false, 0.01f, 0.55f);
			textColor = 0xFFFF6B6B;
			ownSettings.add(new Setting.Bool("absorption", "Include absorption", () -> absorption, v -> absorption = v));
			ownSettings.add(new Setting.Choice("show", "Show", new String[]{"Points", "Hearts", "Percent"}, () -> show, v -> show = v));
			ownSettings.add(new Setting.Bool("max", "Show the maximum", () -> max, v -> max = v).when(() -> show != 2));
		}
		@Override protected String label() { return "❤"; }
		@Override protected String sample() { return "20 / 20"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			float h = mc().player.getHealth();
			float a = absorption ? mc().player.getAbsorptionAmount() : 0;
			if (show == 2) return String.format(Locale.ROOT, "%.0f%%", (h + a) * 100 / Math.max(1, mc().player.getMaxHealth()));
			float k = show == 1 ? 0.5f : 1;
			String f = show == 1 ? "%.1f" : "%.0f";
			return String.format(Locale.ROOT, f, h * k) + (a > 0 ? String.format(Locale.ROOT, " (+" + f + ")", a * k) : "") + (max ? String.format(Locale.ROOT, " / %.0f", mc().player.getMaxHealth() * k) : "");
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
		private int health = 0;
		private boolean name = true, distance = false, below = false;
		public Target() {
			super("target", "Entity info", "Name and health of the entity under your crosshair.", Category.PVP, false, 0.5f, 0.62f);
			ownSettings.add(new Setting.Bool("name", "Show the name", () -> name, v -> name = v));
			ownSettings.add(new Setting.Choice("health", "Health", new String[]{"Points", "Percent", "Hearts", "Hidden"}, () -> health, v -> health = v));
			ownSettings.add(new Setting.Bool("distance", "Show the distance", () -> distance, v -> distance = v));
			ownSettings.add(new Setting.Bool("below", "Below each other", () -> below, v -> below = v));
		}
		@Override protected String label() { return "Target"; }
		@Override protected String sample() { return "Zombie 20/20"; }
		@Override protected String value() {
			Entity e = mc().crosshairPickEntity;
			if (e == null) return null;
			String n = e.getDisplayName().getString();
			List<String> out = new java.util.ArrayList<>();
			if (name) out.add(n);
			if (e instanceof LivingEntity l && health != 3) out.add(switch (health) {
				case 1 -> String.format(Locale.ROOT, "%.0f%%", l.getHealth() * 100 / Math.max(1, l.getMaxHealth()));
				case 2 -> String.format(Locale.ROOT, "%.1f ❤", l.getHealth() / 2);
				default -> String.format(Locale.ROOT, "%.0f/%.0f", l.getHealth(), l.getMaxHealth());
			});
			if (distance && mc().player != null) out.add(String.format(Locale.ROOT, "%.1f m", mc().player.distanceTo(e)));
			return out.isEmpty() ? null : String.join(below ? "\n" : " ", out);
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
		private final Grade grade = new Grade(ownSettings, "", 20, 0.5f, 18, 12);
		@Override protected int valueColor() { return grade.colour(textColor); }
		@Override protected String label() { return "TPS"; }
		@Override protected String sample() { return "20.0"; }
		@Override protected String value() {
			if (mc().player == null) return null;
			double t = com.vantaclient.hud.Stats.tps();
			grade.now = t < 0 ? Double.NaN : t;
			return t < 0 ? "…" : String.format(Locale.ROOT, "%.1f", t);
		}
	}

	public static final class Reach extends TextModule {
		private int decimals = 2, hide = 5;
		private boolean always = false;
		public Reach() {
			super("reach", "Reach", "Distance of your last hit, eye to hitbox.", Category.PVP, false, 0.5f, 0.55f);
			ownSettings.add(new Setting.Num("decimals", "Decimals", 0, 3, 1, "", () -> (float) decimals, v -> decimals = Math.round(v)));
			ownSettings.add(new Setting.Num("hide", "Hide after", 1, 30, 1, " s", () -> (float) hide, v -> hide = Math.round(v)));
			ownSettings.add(new Setting.Bool("always", "Show 0 without a hit", () -> always, v -> always = v));
		}
		@Override protected String label() { return "Reach"; }
		@Override protected String sample() { return "2.84"; }
		@Override protected String value() {
			double r = com.vantaclient.hud.Stats.reach();
			if (r < 0 || com.vantaclient.hud.Stats.reachAge() > hide * 1000L) { if (!always) return null; r = 0; }
			return String.format(Locale.ROOT, "%." + decimals + "f", r);
		}
	}

	public static final class Combo extends TextModule {
		private int from = 2;
		private boolean always = false;
		public Combo() {
			super("combo", "Combo", "Hits in a row without taking damage.", Category.PVP, false, 0.5f, 0.5f);
			ownSettings.add(new Setting.Num("from", "Show from", 1, 10, 1, " hits", () -> (float) from, v -> from = Math.round(v)));
			ownSettings.add(new Setting.Bool("always", "Show 0 without a combo", () -> always, v -> always = v));
		}
		@Override protected String label() { return "Combo"; }
		@Override protected String sample() { return "3"; }
		@Override protected String value() {
			int c = com.vantaclient.hud.Stats.combo();
			return c >= from ? String.valueOf(c) : always ? "0" : null;
		}
	}

	public static final class Light extends TextModule {
		private boolean sky = true;
		public Light() {
			super("light", "Light level", "Block light where you stand (mobs spawn at 0).", Category.WORLD, false, 0.5f, 0.11f);
			ownSettings.add(new Setting.Bool("sky", "Show sky light", () -> sky, v -> sky = v));
		}
		@Override protected String label() { return "Light"; }
		@Override protected String sample() { return "12"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.level == null) return null;
			BlockPos pos = mc.player.blockPosition();
			return mc.level.getBrightness(net.minecraft.world.level.LightLayer.BLOCK, pos) + (sky ? " (sky " + mc.level.getBrightness(net.minecraft.world.level.LightLayer.SKY, pos) + ")" : "");
		}
	}

	/** Counts an item across your whole inventory. */
	static abstract class Count extends TextModule {
		Count(String id, String name, String desc, float y) { super(id, name, desc, Category.PVP, false, 0.99f, y); ownSettings.add(new Setting.Bool("hideNone", "Hide when you have none", () -> hideNone, v -> hideNone = v)); }
		private boolean hideNone = false;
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
			return n == 0 && hideNone ? null : String.valueOf(n);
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
		private boolean other = true;
		public Dimension() {
			super("dimension", "Dimension", "Overworld, Nether or End, with the matching coordinates in the other.", Category.WORLD, false, 0.5f, 0.16f);
			ownSettings.add(new Setting.Bool("other", "Show the matching coordinates", () -> other, v -> other = v));
		}
		@Override protected String label() { return "In"; }
		@Override protected String sample() { return "Overworld · Nether 117 -185"; }
		@Override protected String value() {
			var mc = mc();
			if (mc.player == null || mc.level == null) return null;
			var key = mc.level.dimension();
			double x = mc.player.getX(), z = mc.player.getZ();
			if (!other && key != net.minecraft.world.level.Level.END) return pretty(key.identifier().getPath()).replace("The Nether", "Nether");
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
