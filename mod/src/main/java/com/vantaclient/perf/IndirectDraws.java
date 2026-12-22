package com.vantaclient.perf;

import com.vantaclient.VantaClient;
import org.lwjgl.opengl.GL11C;
import org.lwjgl.opengl.GL15C;
import org.lwjgl.opengl.GL30C;
import org.lwjgl.opengl.GL32C;
import org.lwjgl.opengl.GL40C;
import org.lwjgl.opengl.GL43C;
import org.lwjgl.opengl.GL44C;
import org.lwjgl.system.MemoryUtil;

/**
 * Terrain draw lists through a GPU buffer (glMultiDrawElementsIndirect) instead of the game's own
 * memory (glMultiDrawElementsBaseVertex): the same triangles in the same order, but the driver
 * doesn't have to stop and copy the list for every group of chunks.
 *
 * <p>The buffer is a ring the CPU writes and the GPU reads, in four parts; a fence per part makes
 * sure nothing is overwritten before the GPU has used it.
 */
public final class IndirectDraws {
	private IndirectDraws() {}

	private static final int COMMAND = 20; // count, instances, first index, base vertex, base instance
	private static final int PARTS = 4;
	private static final int PART_SIZE = 512 * 1024;

	public static boolean enabled;
	private static int buffer;
	private static long memory;
	private static int part, used;
	private static final long[] fences = new long[PARTS];
	private static boolean failed;

	public static boolean ready() {
		if (failed) return false;
		if (buffer != 0) return true;
		try {
			int flags = GL30C.GL_MAP_WRITE_BIT | GL44C.GL_MAP_PERSISTENT_BIT | GL44C.GL_MAP_COHERENT_BIT;
			buffer = GL15C.glGenBuffers();
			GL15C.glBindBuffer(GL40C.GL_DRAW_INDIRECT_BUFFER, buffer);
			GL44C.glBufferStorage(GL40C.GL_DRAW_INDIRECT_BUFFER, (long) PARTS * PART_SIZE, flags);
			memory = GL30C.nglMapBufferRange(GL40C.GL_DRAW_INDIRECT_BUFFER, 0, (long) PARTS * PART_SIZE, flags);
			GL15C.glBindBuffer(GL40C.GL_DRAW_INDIRECT_BUFFER, 0);
			if (memory == 0) throw new IllegalStateException("the buffer could not be mapped");
			return true;
		} catch (Throwable t) {
			failed = true;
			VantaClient.LOG.warn("Vanta Boost: indirect draws are not available: {}", t.toString());
			return false;
		}
	}

	/**
	 * Draws one of Sodium's batches. Returns false when it has to be drawn the normal way.
	 *
	 * @param pointers byte offsets into the index buffer (one long each)
	 * @param counts   index counts, {@code vertices} base vertices (one int each)
	 */
	public static boolean draw(long pointers, long counts, long vertices, int size, int mode, int indexType, int indexShift) {
		if (size <= 0) return true;
		int bytes = size * COMMAND;
		if (bytes > PART_SIZE) return false;
		if (used + bytes > PART_SIZE) nextPart();
		int offset = part * PART_SIZE + used;
		long p = memory + offset;
		for (int i = 0; i < size; i++) {
			long at = MemoryUtil.memGetLong(pointers + ((long) i << 3));
			MemoryUtil.memPutInt(p, MemoryUtil.memGetInt(counts + ((long) i << 2)));
			MemoryUtil.memPutInt(p + 4, 1);
			MemoryUtil.memPutInt(p + 8, (int) (at >>> indexShift));
			MemoryUtil.memPutInt(p + 12, MemoryUtil.memGetInt(vertices + ((long) i << 2)));
			MemoryUtil.memPutInt(p + 16, 0);
			p += COMMAND;
		}
		used += bytes;
		GL15C.glBindBuffer(GL40C.GL_DRAW_INDIRECT_BUFFER, buffer);
		GL43C.nglMultiDrawElementsIndirect(mode, indexType, offset, size, 0);
		GL15C.glBindBuffer(GL40C.GL_DRAW_INDIRECT_BUFFER, 0);
		return true;
	}

	private static void nextPart() {
		if (fences[part] != 0) GL32C.glDeleteSync(fences[part]);
		fences[part] = GL32C.glFenceSync(GL32C.GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
		part = (part + 1) % PARTS;
		used = 0;
		long f = fences[part];
		if (f != 0) {
			// never write over a list the GPU still has to read, however long it takes
			int r = GL32C.glClientWaitSync(f, GL32C.GL_SYNC_FLUSH_COMMANDS_BIT, 1_000_000_000L);
			if (r == GL32C.GL_TIMEOUT_EXPIRED || r == GL32C.GL_WAIT_FAILED) GL11C.glFinish();
			GL32C.glDeleteSync(f);
			fences[part] = 0;
		}
	}
}
