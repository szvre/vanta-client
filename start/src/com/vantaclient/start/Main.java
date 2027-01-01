package com.vantaclient.start;

import java.io.File;
import java.io.InputStream;
import java.lang.invoke.MethodHandles;
import java.util.StringJoiner;

/**
 * Starts Fabric with a quicker way to find classes. Fabric asks every jar, one after the other, for each class it
 * loads: with 150 mods (450 jars with what is inside them) that is millions of questions. {@link IndexedUrls} knows
 * which jars have the class's folder and asks only those. If anything here fails, Fabric starts the usual way.
 */
public final class Main {
	private static final String KNOT = "net.fabricmc.loader.impl.launch.knot.";

	private Main() {}

	public static void main(String[] args) throws Throwable {
		String main = System.getProperty("vanta.start.main", KNOT + "KnotClient");
		forgetOwnJar();
		if (!Boolean.getBoolean("vanta.start.off")) {
			try {
				hook();
			} catch (Throwable t) {
				System.err.println("Vanta: starting without the class index (" + t + ")");
			}
		}
		try {
			Class.forName(main).getMethod("main", String[].class).invoke(null, (Object) args);
		} catch (java.lang.reflect.InvocationTargetException e) {
			throw e.getCause();
		}
	}

	/** Fabric's class loader for mods gets {@link IndexedUrls} as its base class instead of Java's URLClassLoader. */
	private static void hook() throws Exception {
		ClassLoader cl = Main.class.getClassLoader();
		String name = KNOT + "KnotClassLoader$DynamicURLClassLoader";
		byte[] b;
		try (InputStream in = cl.getResourceAsStream(name.replace('.', '/') + ".class")) {
			if (in == null) throw new ClassNotFoundException(name);
			b = in.readAllBytes();
		}
		b = Pool.rename(b, "java/net/URLClassLoader", "com/vantaclient/start/IndexedUrls");
		Class<?> neighbour = Class.forName(KNOT + "KnotClassLoaderInterface", false, cl);
		MethodHandles.privateLookupIn(neighbour, MethodHandles.lookup()).defineClass(b);
	}

	/** Fabric takes unknown jars on the class path for libraries of the game. */
	private static void forgetOwnJar() {
		StringJoiner left = new StringJoiner(File.pathSeparator);
		for (String p : System.getProperty("java.class.path", "").split(File.pathSeparator)) if (!p.endsWith("vanta-start.jar")) left.add(p);
		System.setProperty("java.class.path", left.toString());
	}
}
