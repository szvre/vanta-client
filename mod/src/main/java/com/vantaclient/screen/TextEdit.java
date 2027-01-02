package com.vantaclient.screen;

import com.vantaclient.hud.Setting;
import com.vantaclient.util.Keys;
import com.vantaclient.util.Ui;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.input.KeyEvent;

import java.util.function.Consumer;
import java.util.function.IntPredicate;
import java.util.function.Supplier;

/**
 * Typing in one line of text: click to place the cursor, drag to select, arrows, Home/End,
 * Backspace and Delete at the cursor, copy, cut, paste and select all. Every text field of Vanta uses it.
 */
final class TextEdit {
	private static final char VALUE = Setting.Text.VALUE, LINE = Setting.Text.LINE;
	private final Supplier<String> get;
	private final Consumer<String> set;
	private final int max;
	private final IntPredicate allowed;
	private int cursor, anchor; // the selection is everything between the two
	private int first; // first character in view
	private int x, w = 100;
	private boolean selecting;
	private String known = ""; // the text as this class left it
	private long touched, clickedAt;

	private final Supplier<String> value; // what VALUE in the text stands for right now, or null
	private String chip = "";

	TextEdit(Supplier<String> get, Consumer<String> set, int max, IntPredicate allowed) { this(get, set, max, allowed, null); }

	/** With a live value: it is one character of the text (VALUE), drawn as what it says right now. */
	TextEdit(Supplier<String> get, Consumer<String> set, int max, IntPredicate allowed, Supplier<String> value) {
		this.value = value;
		this.get = get;
		this.set = set;
		this.max = max;
		this.allowed = allowed;
		known = get.get();
		cursor = anchor = known.length();
	}

	/** The text, with the cursor at its end when something else has changed it. */
	private String sync() {
		if (value != null) chip = " " + Ui.clip(value.get(), Math.max(20, w / 2)) + " ";
		String t = get.get();
		if (!t.equals(known)) {
			known = t;
			cursor = anchor = t.length();
			first = 0;
		}
		return t;
	}

	private void put(String t, int at) {
		set.accept(t);
		known = t;
		cursor = anchor = at;
		first = Math.min(first, t.length());
		touched = System.currentTimeMillis();
	}

	/** The text as it is drawn. */
	private String shown(String s) {
		return value == null ? s : s.replace(String.valueOf(VALUE), chip).replace(String.valueOf(LINE), " ↵ ");
	}
	private int width(String s) { return Ui.width(shown(s)); }
	/** The placeholders in words (for the clipboard), and back. */
	private String words(String s) { return value == null ? s : s.replace(String.valueOf(VALUE), "{value}").replace(String.valueOf(LINE), "{line}"); }
	private String marks(String s) { return value == null ? s : s.replace("{value}", String.valueOf(VALUE)).replace("{line}", String.valueOf(LINE)); }

	private void draw(GuiGraphics g, String s, int x, int y) {
		if (value == null) { Ui.text(g, s, x, y, Ui.TEXT, false); return; }
		for (int a = 0, b; a < s.length(); a = b) {
			char c = s.charAt(a);
			b = a + 1;
			if (c != VALUE && c != LINE) while (b < s.length() && s.charAt(b) != VALUE && s.charAt(b) != LINE) b++;
			String part = s.substring(a, b);
			int pw = width(part);
			if (c == VALUE) Ui.round(g, x, y - 2, pw, 12, 3, Ui.alpha(Ui.accent(), 0x48));
			Ui.text(g, shown(part), x, y, c == LINE ? Ui.MUTED : Ui.TEXT, false);
			x += pw;
		}
	}

	private void move(int to, boolean keep) {
		cursor = to;
		if (!keep) anchor = to;
		touched = System.currentTimeMillis();
	}

	private int from() { return Math.min(cursor, anchor); }
	private int to() { return Math.max(cursor, anchor); }
	private static int next(String t, int i) { return i >= t.length() ? t.length() : t.offsetByCodePoints(i, 1); }
	private static int prev(String t, int i) { return i <= 0 ? 0 : t.offsetByCodePoints(i, -1); }

	/** The part of t from a on that fits into the field. */
	private int lastVisible(String t, int a) {
		int e = a;
		while (e < t.length()) {
			int n = next(t, e);
			if (width(t.substring(a, n)) > w) break;
			e = n;
		}
		return e;
	}

	/** Where the text is on the screen. */
	void at(int x, int w) { this.x = x; this.w = w; }

	void render(GuiGraphics g, int x, int y, int w, boolean focused) {
		at(x, w);
		String t = sync();
		if (focused) {
			if (cursor < first) first = cursor;
			while (first < cursor && width(t.substring(first, cursor)) > w - 1) first = next(t, first);
			while (first > 0 && width(t.substring(prev(t, first))) <= w - 1) first = prev(t, first); // no empty space at the end
		} else first = 0;
		int end = lastVisible(t, first);
		if (focused && from() != to()) {
			int a = Math.max(first, Math.min(end, from())), b = Math.max(first, Math.min(end, to()));
			int ax = x + width(t.substring(first, a));
			Ui.rect(g, ax, y - 2, x + width(t.substring(first, b)) - ax, 12, Ui.alpha(Ui.accent(), 0x80));
		}
		draw(g, t.substring(first, end), x, y);
		if (focused && ((System.currentTimeMillis() - touched) / 500) % 2 == 0) Ui.rect(g, x + width(t.substring(first, cursor)), y - 2, 1, 12, Ui.TEXT);
	}

	private int indexAt(double mx) {
		String t = sync();
		int i = Math.min(first, t.length()), before = 0;
		while (i < t.length()) {
			int n = next(t, i), width = width(t.substring(first, n));
			if (mx < x + (before + width) / 2.0) return i;
			if (width > w) return i;
			before = width;
			i = n;
		}
		return i;
	}

	/** Puts the cursor where the mouse is; a second click right after selects everything. */
	void click(double mx) {
		long now = System.currentTimeMillis();
		int i = indexAt(mx);
		if (now - clickedAt < 300 && i == cursor) {
			anchor = 0;
			cursor = known.length();
			selecting = false;
			clickedAt = 0;
		} else {
			move(i, false);
			selecting = true;
			clickedAt = now;
		}
		touched = now;
	}

	boolean drag(double mx) {
		if (!selecting) return false;
		String t = sync();
		if (mx < x && first > 0) first = prev(t, first);
		move(mx > x + w ? next(t, lastVisible(t, first)) : indexAt(mx), true);
		return true;
	}

	boolean release() {
		boolean was = selecting;
		selecting = false;
		return was;
	}

	/** Puts text in at the cursor, in place of what is selected. */
	void type(String s) {
		String t = sync();
		String head = t.substring(0, from()), tail = t.substring(to());
		StringBuilder in = new StringBuilder();
		for (int c : marks(s).codePoints().toArray()) {
			if (c < 32 || c == 127 || !allowed.test(c)) continue;
			if (head.length() + in.length() + Character.charCount(c) + tail.length() > max) break;
			in.appendCodePoint(c);
		}
		if (in.length() == 0) return;
		head = marks(head + in); // also when {value} was typed letter by letter
		put(head + tail, head.length());
	}

	/** @return true when the key did something here. */
	boolean key(KeyEvent ev) {
		String t = sync();
		boolean shift = ev.hasShiftDown(), some = from() != to();
		if (ev.isSelectAll()) { anchor = 0; cursor = t.length(); return true; }
		if (ev.isCopy() || ev.isCut()) {
			if (some) Minecraft.getInstance().keyboardHandler.setClipboard(words(t.substring(from(), to())));
			if (some && ev.isCut()) put(t.substring(0, from()) + t.substring(to()), from());
			return true;
		}
		if (ev.isPaste()) { type(Minecraft.getInstance().keyboardHandler.getClipboard()); return true; }
		switch (Keys.of(ev)) {
			case Keys.BACKSPACE, Keys.DELETE -> {
				int a = from(), b = to();
				if (!some) { if (Keys.of(ev) == Keys.BACKSPACE) a = prev(t, a); else b = next(t, b); }
				if (a != b) put(t.substring(0, a) + t.substring(b), a);
			}
			case Keys.ENTER -> {
				if (value == null || !shift) return false;
				type(String.valueOf(LINE));
			}
			case Keys.LEFT -> move(some && !shift ? from() : prev(t, cursor), shift);
			case Keys.RIGHT -> move(some && !shift ? to() : next(t, cursor), shift);
			case Keys.HOME -> move(0, shift);
			case Keys.END -> move(t.length(), shift);
			default -> { return false; }
		}
		return true;
	}

	int cursor() { sync(); return cursor; }
	/** Developer self-test: where on the screen a character begins. */
	int xOf(int i) { String t = sync(); return x + width(t.substring(Math.min(first, i), i)); }
}
