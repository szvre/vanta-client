package com.vantaclient.compat;

import com.mojang.authlib.minecraft.UserApiService;
import com.mojang.authlib.yggdrasil.YggdrasilAuthenticationService;
import net.minecraft.client.Minecraft;

/** Version-specific auth plumbing (1.21.11; mod-26.3 has its own copy). */
public final class Auth {
	private Auth() {}

	public static UserApiService userApi(Minecraft mc, String accessToken) {
		try {
			return new YggdrasilAuthenticationService(mc.getProxy()).createUserApiService(accessToken);
		} catch (Exception e) {
			return UserApiService.OFFLINE;
		}
	}
}
