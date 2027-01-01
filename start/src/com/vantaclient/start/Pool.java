package com.vantaclient.start;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Changes one name in a class file's list of names. */
final class Pool {
	private Pool() {}

	static byte[] rename(byte[] file, String from, String to) throws IOException {
		DataInputStream in = new DataInputStream(new ByteArrayInputStream(file));
		ByteArrayOutputStream bytes = new ByteArrayOutputStream(file.length + 64);
		DataOutputStream out = new DataOutputStream(bytes);
		out.writeLong(in.readLong()); // magic and version
		int n = in.readUnsignedShort();
		out.writeShort(n);
		boolean found = false;
		for (int i = 1; i < n; i++) {
			int tag = in.readUnsignedByte();
			out.writeByte(tag);
			switch (tag) {
				case 1 -> {
					String s = in.readUTF();
					if (s.equals(from)) {
						s = to;
						found = true;
					}
					out.writeUTF(s);
				}
				case 3, 4, 9, 10, 11, 12, 17, 18 -> out.writeInt(in.readInt());
				case 5, 6 -> {
					out.writeLong(in.readLong());
					i++;
				}
				case 7, 8, 16, 19, 20 -> out.writeShort(in.readUnsignedShort());
				case 15 -> {
					out.writeByte(in.readUnsignedByte());
					out.writeShort(in.readUnsignedShort());
				}
				default -> throw new IOException("unknown entry " + tag);
			}
		}
		if (!found) throw new IOException(from + " is not used there");
		in.transferTo(out);
		return bytes.toByteArray();
	}
}
