package com.vantabench;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.lwjgl.opengl.GL33C;

import java.util.HashMap;
import java.util.Map;

/** -Dvantabench.passes=true: how long the graphics card works on each named part of a frame (one frame in ten). */
public final class Passes {
	private Passes() {}
	static final boolean ON = Boolean.getBoolean("vantabench.passes");
	private static final int MAX = 600, RING = 6;
	private static final int[][] q = new int[RING][];
	private static final String[][] names = new String[RING][MAX];
	private static final int[] count = new int[RING];
	private static final Map<String, long[]> total = new HashMap<>(); // name -> {ns, times}
	private static int frame, cur = -1, turn, frames;
	private static long whole;

	public static void mark(String name) {
		if (cur < 0 || count[cur] >= MAX) return;
		int i = count[cur]++;
		names[cur][i] = name;
		GL33C.glQueryCounter(q[cur][i], GL33C.GL_TIMESTAMP);
	}

	static void frame(boolean measuring) {
		if (!ON || !measuring) return;
		if (cur >= 0) { mark("end"); cur = -1; }
		if (frame++ % 10 != 0) return;
		int s = turn++ % RING;
		if (q[s] == null) { q[s] = new int[MAX]; GL33C.glGenQueries(q[s]); }
		else {
			long a = GL33C.glGetQueryObjectui64(q[s][0], GL33C.GL_QUERY_RESULT), first = a;
			for (int i = 1; i < count[s]; i++) {
				long b = GL33C.glGetQueryObjectui64(q[s][i], GL33C.GL_QUERY_RESULT);
				long[] t = total.computeIfAbsent(names[s][i - 1], k -> new long[2]);
				t[0] += b - a; t[1]++;
				a = b;
			}
			whole += a - first;
			frames++;
		}
		count[s] = 0;
		cur = s;
		mark("frame start");
	}

	static JsonObject result() {
		JsonObject r = new JsonObject();
		if (frames == 0) return r;
		r.addProperty("usPerFrame", whole / frames / 1000);
		JsonArray a = new JsonArray();
		total.entrySet().stream().sorted((x, y) -> Long.compare(y.getValue()[0], x.getValue()[0])).limit(40)
				.forEach(e -> a.add(String.format(java.util.Locale.ROOT, "%6.1f us  x%.1f  %s", e.getValue()[0] / 1000.0 / frames, (double) e.getValue()[1] / frames, e.getKey())));
		r.add("passes", a);
		return r;
	}
}
