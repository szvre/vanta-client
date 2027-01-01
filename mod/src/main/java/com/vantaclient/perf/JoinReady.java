package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import com.vantaclient.config.VantaConfig;
import net.minecraft.client.Minecraft;

import javax.management.ObjectName;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The first join of a game used to stop the picture for about a second: Java reads the parts of Minecraft and of the
 * mods that only a world needs at the moment they are needed, a few thousand of them at once. Vanta writes down which
 * ones those were (config/vanta/join-classes.txt) and next time loads them in the background while the game starts.
 * They are only loaded, not run, so nothing happens earlier than it would have. -Dvanta.joinReady.off=true switches it off.
 */
public final class JoinReady {
	private JoinReady() {}

	private static final boolean OFF = Boolean.getBoolean("vanta.joinReady.off");
	private static final int MOST = 12000, PLAYED = 20 * 20;
	/** One line of Java's own class list: "|  |--com.example.Thing/0x00001234" or the same with "/null". */
	private static final Pattern LINE = Pattern.compile("^[|\\s-]*([\\w.$]+)/(?:0x[0-9a-f]+|null)");
	private static boolean started, learned;
	private static volatile boolean loading;
	private static Set<String> before;
	private static int inWorld;

	/** Every client tick. */
	public static void tick(Minecraft mc) {
		if (OFF || learned) return;
		if (!started) {
			started = true;
			background(JoinReady::load);
		}
		if (mc.level == null) {
			// what is there before the first world: asked once, in a menu, where nobody sees a short stop
			if (before == null && !loading && mc.screen != null && mc.getOverlay() == null) before = loaded();
			else if (inWorld > PLAYED) learn();
		} else inWorld++;
	}

	/** The game is closing. */
	public static void ended() {
		if (!OFF && inWorld > PLAYED) learn();
	}

	private static Path file() { return VantaConfig.dir().resolve("join-classes.txt"); }

	private static void load() {
		loading = true;
		try {
			if (!Files.isRegularFile(file())) return;
			ClassLoader game = JoinReady.class.getClassLoader();
			long start = System.nanoTime();
			int done = 0, gone = 0;
			for (String name : Files.readAllLines(file())) {
				if (name.isBlank() || done + gone >= MOST) continue;
				try {
					Class.forName(name, false, game);
					done++;
				} catch (Throwable t) {
					gone++; // the mod was removed or updated
				}
			}
			VantaClient.LOG.info("Vanta: got {} parts of the game ready for joining in {} ms{}", done, (System.nanoTime() - start) / 1_000_000, gone == 0 ? "" : " (" + gone + " no longer there)");
		} catch (Exception e) {
			VantaClient.LOG.warn("Vanta: could not get ready for joining: {}", e.toString());
		} finally {
			loading = false;
		}
	}

	/** Adds what this game needed for its worlds to the list. */
	private static void learn() {
		learned = true;
		Set<String> menu = before;
		before = null;
		Set<String> now = menu == null ? null : loaded();
		if (now == null) return;
		now.removeAll(menu);
		try {
			Set<String> all = new java.util.LinkedHashSet<>();
			if (Files.isRegularFile(file())) all.addAll(Files.readAllLines(file()));
			int known = all.size();
			all.addAll(now);
			if (all.size() == known) return;
			List<String> lines = new ArrayList<>(all);
			if (lines.size() > MOST) lines = lines.subList(lines.size() - MOST, lines.size());
			Files.createDirectories(file().getParent());
			Files.write(file(), lines);
		} catch (Exception e) {
			VantaClient.LOG.warn("Vanta: could not write down what joining needs: {}", e.toString());
		}
	}

	/** Names of all classes the game has loaded so far; null when Java doesn't say. */
	private static Set<String> loaded() {
		try {
			Object text = ManagementFactory.getPlatformMBeanServer().invoke(new ObjectName("com.sun.management:type=DiagnosticCommand"), "vmClassHierarchy", new Object[]{new String[0]}, new String[]{String[].class.getName()});
			return names(String.valueOf(text));
		} catch (Throwable t) {
			VantaClient.LOG.info("Vanta: Java doesn't tell which classes are loaded ({})", t.toString());
			learned = true;
			return null;
		}
	}

	/** Only classes that can be loaded by name: none of Java's own and none that are made while the game runs. */
	static Set<String> names(String hierarchy) {
		Set<String> out = new HashSet<>();
		for (String line : hierarchy.split("\n")) {
			Matcher m = LINE.matcher(line);
			if (!m.find()) continue;
			String name = m.group(1);
			if (name.contains("$$Lambda") || name.contains("LambdaForm") || name.startsWith("java.") || name.startsWith("javax.") || name.startsWith("jdk.") || name.startsWith("sun.") || name.startsWith("com.sun.") || name.contains("$Proxy") || name.startsWith("org.spongepowered.asm.synthetic")) continue;
			out.add(name);
		}
		return out;
	}

	private static void background(Runnable work) {
		Thread t = new Thread(work, "Vanta join ready");
		t.setDaemon(true);
		t.setPriority(Thread.MIN_PRIORITY + 1);
		t.start();
	}
}
