package com.vantaclient.compat;

import com.mojang.authlib.minecraft.UserApiService;
import com.mojang.authlib.services.MinecraftServicesDiscoveryService;
import net.minecraft.client.Minecraft;

/** Version-specific auth plumbing (26.3). */
public final class Auth {
	private Auth() {}

	public static UserApiService userApi(Minecraft mc, String accessToken) {
		try {
			return MinecraftServicesDiscoveryService.create(mc.getProxy()).createUserApiService(accessToken);
		} catch (Exception e) {
			return UserApiService.OFFLINE;
		}
	}
}
