package com.vantaclient.hud;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import com.vantaclient.util.Ui;

import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * One editable option of a HUD module. The same descriptor drives the settings UI and the
 * JSON save file, so every option shown is also saved.
 */
public abstract class Setting<T> {
	public final String key;
	public final String label;
	protected final Supplier<T> getter;
	protected final Consumer<T> setter;

	protected Setting(String key, String label, Supplier<T> getter, Consumer<T> setter) {
		this.key = key;
		this.label = label;
		this.getter = getter;
		this.setter = setter;
	}

	/** Shown only while this is true (e.g. background colour only when the background is on). */
	public java.util.function.BooleanSupplier shownIf = () -> true;

	public Setting<T> when(java.util.function.BooleanSupplier c) { this.shownIf = c; return this; }

	public T get() { return getter.get(); }
	public void set(T v) { setter.accept(v); }

	public abstract JsonElement write();
	public abstract void read(JsonElement e);

	public void save(JsonObject o) {
		JsonElement e = write();
		if (e != null) o.add(key, e);
	}

	public void load(JsonObject o) {
		if (o.has(key)) {
			try { read(o.get(key)); } catch (Exception ignored) { /* keep default */ }
		}
	}

	public static final class Bool extends Setting<Boolean> {
		public Bool(String key, String label, Supplier<Boolean> g, Consumer<Boolean> s) { super(key, label, g, s); }
		@Override public JsonElement write() { return new JsonPrimitive(get()); }
		@Override public void read(JsonElement e) { set(e.getAsBoolean()); }
	}

	public static final class Num extends Setting<Float> {
		public final float min, max, step;
		public final String unit;
		/** Shown instead of the number at the slider's top end (e.g. "Unlimited"). */
		public String maxLabel;
		public Num maxLabel(String l) { maxLabel = l; return this; }
		public Num(String key, String label, float min, float max, float step, String unit, Supplier<Float> g, Consumer<Float> s) {
			super(key, label, g, s);
			this.min = min; this.max = max; this.step = step; this.unit = unit;
		}
		public float clamp(float v) {
			float c = Math.max(min, Math.min(max, v));
			return step > 0 ? Math.round(c / step) * step : c;
		}
		public String display() {
			float v = get();
			if (maxLabel != null && v >= max) return maxLabel;
			String n = step >= 1 ? String.valueOf(Math.round(v)) : String.format("%.2f", v);
			return n + unit;
		}
		@Override public JsonElement write() { return new JsonPrimitive(get()); }
		@Override public void read(JsonElement e) { set(clamp(e.getAsFloat())); }
	}

	public static final class Color extends Setting<Integer> {
		public Color(String key, String label, Supplier<Integer> g, Consumer<Integer> s) { super(key, label, g, s); }
		@Override public JsonElement write() { return new JsonPrimitive(Ui.hex(get())); }
		@Override public void read(JsonElement e) { set(Ui.parseHex(e.getAsString(), get())); }
	}

	public static class Choice extends Setting<Integer> {
		public final String[] options;
		public Choice(String key, String label, String[] options, Supplier<Integer> g, Consumer<Integer> s) {
			super(key, label, g, s);
			this.options = options;
		}
		public void cycle(int dir) { set(Math.floorMod(get() + dir, options.length)); }
		@Override public JsonElement write() { return new JsonPrimitive(options[Math.floorMod(get(), options.length)]); }
		@Override public void read(JsonElement e) {
			String s = e.getAsString();
			for (int i = 0; i < options.length; i++) if (options[i].equals(s)) set(i);
		}
	}

	public static final class Text extends Setting<String> {
		/** While typing, the live value and a line break are one character each (see TextEdit). */
		public static final char VALUE = '\uE000', LINE = '\uE001';
		public final int maxLength;
		/** What the field shows and takes while typing; the saved text unless {@link #live} is used. */
		public Supplier<String> shown;
		public Consumer<String> typed;
		/** The live value drawn in place of VALUE, or null. */
		public Supplier<String> value;
		public Text live(Supplier<String> shown, Consumer<String> typed, Supplier<String> value) {
			this.shown = shown;
			this.typed = typed;
			this.value = value;
			return this;
		}
		public Text(String key, String label, int maxLength, Supplier<String> g, Consumer<String> s) {
			super(key, label, g, s);
			this.maxLength = maxLength;
			shown = g;
			typed = s;
		}
		@Override public JsonElement write() { return new JsonPrimitive(get()); }
		@Override public void read(JsonElement e) {
			String s = e.getAsString();
			set(s.length() > maxLength ? s.substring(0, maxLength) : s);
		}
	}

	/** A section title between groups of settings. */
	public static final class Header extends Setting<Void> {
		public Header(String label) { super("#" + label, label, () -> null, v -> {}); }
		@Override public JsonElement write() { return null; }
		@Override public void read(JsonElement e) {}
	}

	/** A selectable card: a title, one line saying what it does, and a selected state. */
	public static final class Card extends Setting<Void> {
		public final Supplier<String> description;
		public final java.util.function.BooleanSupplier selected;
		public final Runnable run;
		public String tag;
		public Card(String key, String title, Supplier<String> description, java.util.function.BooleanSupplier selected, Runnable run) {
			super(key, title, () -> null, v -> {});
			this.description = description;
			this.selected = selected;
			this.run = run;
		}
		public Card tag(String t) { this.tag = t; return this; }
		@Override public JsonElement write() { return null; }
		@Override public void read(JsonElement e) {}
	}

	public static final class Action extends Setting<Void> {
		public final Runnable run;
		public Action(String key, String label, Runnable run) {
			super(key, label, () -> null, v -> {});
			this.run = run;
		}
		@Override public JsonElement write() { return null; }
		@Override public void read(JsonElement e) {}
	}
}
