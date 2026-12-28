package com.vantaclient.compat;

/** A typed letter. Minecraft has such a class since 1.21.9. */
public record CharacterEvent(int codepoint, int modifiers) {
	public String codepointAsString() { return Character.toString(codepoint); }
}
