package com.vantaclient.start;

import java.io.File;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.jar.Attributes;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import java.util.jar.Manifest;

/**
 * A URLClassLoader that knows which of its jars have classes in which folder. Gives the same answers in the same
 * order; only the jars that can't have the class are left out. Everything but classes is looked up as always.
 */
public class IndexedUrls extends URLClassLoader {
	static {
		registerAsParallelCapable();
	}

	/** One jar, asked through a loader of its own, so its answers are exactly Java's. */
	private record Jar(URLClassLoader loader, Set<String> folders) {}

	private static final Jar[] NONE = {};
	private static final String VERSIONS = "META-INF/versions/";

	private final List<URL> waiting = new ArrayList<>();
	private volatile Map<String, Jar[]> index = Map.of();
	private volatile boolean news;
	private volatile boolean usual; // something that is not a readable jar was added: no index then

	public IndexedUrls(URL[] urls, ClassLoader parent) {
		super(urls, parent);
		for (URL u : urls) add(u);
	}

	@Override
	protected void addURL(URL url) {
		super.addURL(url);
		add(url);
	}

	private void add(URL url) {
		synchronized (waiting) {
			waiting.add(url);
			news = true;
		}
	}

	@Override
	public URL findResource(String name) {
		if (usual || !name.endsWith(".class")) return super.findResource(name);
		if (news) read();
		if (usual) return super.findResource(name);
		for (Jar j : index.getOrDefault(folder(name), NONE)) {
			URL u = j.loader.findResource(name);
			if (u != null) return u;
		}
		return null;
	}

	private void read() {
		synchronized (waiting) {
			if (!news) return;
			List<Jar> jars = waiting.parallelStream().map(IndexedUrls::open).toList();
			if (jars.contains(null)) {
				usual = true;
				return;
			}
			Map<String, Jar[]> next = new HashMap<>(index);
			for (Jar j : jars) for (String f : j.folders) {
				Jar[] old = next.getOrDefault(f, NONE), all = java.util.Arrays.copyOf(old, old.length + 1);
				all[old.length] = j;
				next.put(f, all);
			}
			index = next;
			waiting.clear();
			news = false;
		}
	}

	private static Jar open(URL url) {
		try {
			File file = new File(url.toURI());
			if (!file.isFile()) return null;
			Set<String> folders = new HashSet<>();
			try (JarFile zip = new JarFile(file, false)) {
				if (pointsElsewhere(zip, url)) return null;
				String last = null;
				for (Enumeration<JarEntry> e = zip.entries(); e.hasMoreElements(); ) {
					String n = e.nextElement().getName();
					if (!n.endsWith(".class")) continue;
					String f = folder(n);
					if (f.equals(last)) continue;
					folders.add(last = f);
					if (n.startsWith(VERSIONS)) { // a class for newer Java versions is found under its usual name
						int s = n.indexOf('/', VERSIONS.length());
						if (s > 0) folders.add(folder(n.substring(s + 1)));
					}
				}
			}
			return new Jar(new URLClassLoader(new URL[]{url}, null), folders);
		} catch (Exception e) {
			return null;
		}
	}

	/** A jar can name other jars that belong to it; Java looks into those too. */
	private static boolean pointsElsewhere(JarFile jar, URL url) throws Exception {
		Manifest m = jar.getManifest();
		String more = m == null ? null : m.getMainAttributes().getValue(Attributes.Name.CLASS_PATH);
		if (more == null) return false;
		for (String p : more.trim().split("\\s+")) if (!p.isEmpty()) {
			URL u = new URL(url, p);
			if (!"file".equals(u.getProtocol()) || new File(u.toURI()).exists()) return true;
		}
		return false;
	}

	private static String folder(String name) {
		int s = name.lastIndexOf('/');
		return s < 0 ? "" : name.substring(0, s);
	}

	@Override
	public void close() throws java.io.IOException {
		for (Jar[] js : index.values()) for (Jar j : js) j.loader.close();
		super.close();
	}
}
