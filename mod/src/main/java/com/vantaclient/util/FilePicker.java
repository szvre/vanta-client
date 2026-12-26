package com.vantaclient.util;

import org.lwjgl.PointerBuffer;
import org.lwjgl.system.MemoryStack;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

/**
 * The system "Open" dialog, on top of the game window. Uses LWJGL's tinyfd when the game ships
 * it (1.21.x), else a Windows dialog owned by an always-on-top window. Call it off the render
 * thread: it waits until you pick a file or cancel.
 */
public final class FilePicker {
	private FilePicker() {}

	/** A chosen .png file, or null if cancelled. */
	public static Path png(String title) {
		String home = System.getProperty("user.home");
		Path pics = Path.of(home, "Pictures");
		String start = (Files.isDirectory(pics) ? pics : Path.of(home)).toString() + java.io.File.separator;
		String chosen;
		try {
			chosen = tinyfd(title, start);
		} catch (Throwable notAvailable) {
			chosen = windows(title, start);
		}
		if (chosen == null || chosen.isBlank()) return null;
		Path p;
		try {
			p = Path.of(chosen.trim());
		} catch (java.nio.file.InvalidPathException e) {
			return null; // an error message instead of a file
		}
		return Files.isRegularFile(p) && p.toString().toLowerCase(Locale.ROOT).endsWith(".png") ? p : null;
	}

	private static String tinyfd(String title, String start) throws Exception {
		Class<?> c = Class.forName("org.lwjgl.util.tinyfd.TinyFileDialogs");
		Method m = c.getMethod("tinyfd_openFileDialog", CharSequence.class, CharSequence.class, PointerBuffer.class, CharSequence.class, boolean.class);
		try (MemoryStack stack = MemoryStack.stackPush()) {
			PointerBuffer filters = stack.mallocPointer(1);
			filters.put(stack.UTF8("*.png"));
			filters.flip();
			return (String) m.invoke(null, title, start, filters, "PNG image", false);
		}
	}

	private static String windows(String title, String start) {
		if (!System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win")) return null;
		String script = "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; Add-Type -AssemblyName System.Windows.Forms;"
				+ "$o = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false};"
				+ "$d = New-Object System.Windows.Forms.OpenFileDialog;"
				+ "$d.Title = $env:VANTA_TITLE; $d.Filter = 'PNG image (*.png)|*.png'; $d.InitialDirectory = $env:VANTA_START;"
				+ "if ($d.ShowDialog($o) -eq 'OK') { [Console]::Out.Write($d.FileName) }";
		try {
			ProcessBuilder pb = new ProcessBuilder("powershell.exe", "-NoProfile", "-STA", "-NonInteractive", "-Command", script).redirectErrorStream(true);
			pb.environment().put("VANTA_TITLE", title);
			pb.environment().put("VANTA_START", start);
			Process p = pb.start();
			String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
			p.waitFor();
			return out;
		} catch (Exception e) {
			return null;
		}
	}
}
