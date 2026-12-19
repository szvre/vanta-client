package com.vantaclient.mixin;

import net.minecraft.client.Minecraft;
import net.minecraft.client.User;
import net.minecraft.client.multiplayer.ProfileKeyPairManager;
import net.minecraft.client.multiplayer.chat.report.ReportingContext;
import com.mojang.authlib.minecraft.UserApiService;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.gen.Accessor;

import java.util.concurrent.CompletableFuture;

/** Lets Vanta swap the signed-in account without restarting (title screen only). */
@Mixin(Minecraft.class)
public interface MinecraftAccessor {
	@Mutable @Accessor("user") void vanta$setUser(User u);
	@Mutable @Accessor("userApiService") void vanta$setUserApiService(UserApiService s);
	@Mutable @Accessor("userPropertiesFuture") void vanta$setUserPropertiesFuture(CompletableFuture<UserApiService.UserProperties> f);
	@Mutable @Accessor("profileKeyPairManager") void vanta$setProfileKeyPairManager(ProfileKeyPairManager m);
	@Accessor("reportingContext") void vanta$setReportingContext(ReportingContext c);
	@SuppressWarnings("rawtypes")
	@Mutable @Accessor("profileFuture") void vanta$setProfileFuture(CompletableFuture f);
}
