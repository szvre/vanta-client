import { HttpError, postJson, request, sleep, getJson } from '../core/http'
import type { DeviceCodePrompt } from '@shared/types'

/**
 * Microsoft -> Xbox Live -> XSTS -> Minecraft authentication, the same chain the official
 * launcher uses. Sign-in happens on Microsoft's own page in the user's browser (OAuth 2.0
 * device code flow), so Vanta never sees or stores a password.
 */

export const MS_AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
export const MS_SCOPE = 'XboxLive.signin offline_access'
const SCOPE = MS_SCOPE
/** Microsoft's standard redirect URI for desktop apps (register it under "Mobile and desktop applications"). */
export const NATIVE_REDIRECT = 'https://login.microsoftonline.com/common/oauth2/nativeclient'

export interface MsTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export interface McSession {
  accessToken: string
  expiresAt: number
  uuid: string
  name: string
  xuid?: string
  profile: McProfile
}

export interface McProfile {
  id: string
  name: string
  skins: { id: string; state: string; url: string; variant: 'CLASSIC' | 'SLIM'; alias?: string }[]
  capes: { id: string; state: string; url: string; alias: string }[]
}

export class AuthError extends Error {
  constructor(
    message: string,
    public code: string
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

async function form<T>(url: string, body: Record<string, string>, signal?: AbortSignal): Promise<{ status: number; json: T }> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(body).toString(),
    signal,
    retries: 1
  })
  const text = await res.text()
  let json: T
  try {
    json = JSON.parse(text) as T
  } catch {
    throw new AuthError(`Microsoft sign-in returned an unexpected response (HTTP ${res.status})`, 'bad_response')
  }
  return { status: res.status, json }
}

/** Step 1: ask Microsoft for a device code. */
export async function startDeviceCode(clientId: string): Promise<DeviceCodePrompt & { deviceCode: string; interval: number }> {
  const { status, json } = await form<{
    device_code: string
    user_code: string
    verification_uri: string
    expires_in: number
    interval: number
    message: string
    error?: string
    error_description?: string
  }>(`${MS_AUTHORITY}/devicecode`, { client_id: clientId, scope: SCOPE })
  if (status !== 200 || json.error) {
    if (json.error === 'invalid_client' || json.error === 'unauthorized_client') {
      throw new AuthError(
        'The Microsoft app registration (client ID) is not set up for personal Microsoft accounts. See docs/SETUP.md.',
        'invalid_client'
      )
    }
    throw new AuthError(json.error_description?.split('\r\n')[0] ?? 'Could not start Microsoft sign-in', json.error ?? 'devicecode')
  }
  return {
    deviceCode: json.device_code,
    userCode: json.user_code,
    verificationUri: json.verification_uri,
    expiresIn: json.expires_in,
    interval: json.interval,
    message: json.message
  }
}

/** Step 2: wait until the user has approved the code in their browser. */
export async function pollDeviceCode(clientId: string, deviceCode: string, interval: number, expiresIn: number, signal: AbortSignal): Promise<MsTokens> {
  const deadline = Date.now() + expiresIn * 1000
  let wait = Math.max(interval, 2) * 1000
  while (Date.now() < deadline) {
    await sleep(wait)
    if (signal.aborted) throw new AuthError('Sign-in cancelled', 'cancelled')
    const { json } = await form<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }>(
      `${MS_AUTHORITY}/token`,
      { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: deviceCode },
      signal
    )
    if (json.access_token && json.refresh_token) {
      return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
    }
    switch (json.error) {
      case 'authorization_pending':
        continue
      case 'slow_down':
        wait += 5000
        continue
      case 'authorization_declined':
        throw new AuthError('Sign-in was declined in the browser', 'declined')
      case 'expired_token':
        throw new AuthError('The sign-in code expired. Try again.', 'expired')
      default:
        throw new AuthError(json.error_description?.split('\r\n')[0] ?? 'Microsoft sign-in failed', json.error ?? 'token')
    }
  }
  throw new AuthError('The sign-in code expired. Try again.', 'expired')
}

/** Authorization-code flow: swaps the one-time code from the sign-in window for tokens (PKCE). */
export async function exchangeCode(clientId: string, code: string, verifier: string): Promise<MsTokens> {
  const { json } = await form<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }>(
    `${MS_AUTHORITY}/token`,
    { grant_type: 'authorization_code', client_id: clientId, code, redirect_uri: NATIVE_REDIRECT, code_verifier: verifier, scope: SCOPE }
  )
  if (!json.access_token || !json.refresh_token) {
    throw new AuthError(json.error_description?.split('\r\n')[0] ?? 'Microsoft did not accept the sign-in. Try again.', json.error ?? 'token')
  }
  return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
}

export async function refreshMs(clientId: string, refreshToken: string): Promise<MsTokens> {
  const { json } = await form<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }>(
    `${MS_AUTHORITY}/token`,
    { grant_type: 'refresh_token', client_id: clientId, refresh_token: refreshToken, scope: SCOPE }
  )
  if (!json.access_token) {
    throw new AuthError('Your Microsoft sign-in expired. Sign in again.', json.error === 'invalid_grant' ? 'reauth' : json.error ?? 'refresh')
  }
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? refreshToken, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
}

const XSTS_ERRORS: Record<string, string> = {
  '2148916227': 'This Xbox account is banned.',
  '2148916229': 'This account is restricted by parental controls. A parent must allow online play at account.xbox.com.',
  '2148916233': 'This Microsoft account has no Xbox profile yet. Sign in once at minecraft.net or xbox.com to create one, then try again.',
  '2148916234': 'Accept the Xbox terms first: sign in at xbox.com once, then try again.',
  '2148916235': 'Xbox Live is not available in your country or region.',
  '2148916236': 'This account needs adult verification (South Korea) at xbox.com.',
  '2148916237': 'This account needs adult verification (South Korea) at xbox.com.',
  '2148916238': 'This is a child account. An adult must add it to a Microsoft family to play.'
}

/** Steps 3-6: Xbox Live, XSTS, Minecraft token, ownership and profile. */
export async function minecraftLogin(msAccessToken: string): Promise<McSession> {
  const xbl = await postJson<{ Token: string; DisplayClaims: { xui: { uhs: string }[] } }>('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT'
  }).catch((e) => {
    throw new AuthError(`Xbox Live sign-in failed (${e instanceof HttpError ? e.status : 'network'})`, 'xbl')
  })
  const uhs = xbl.DisplayClaims.xui[0]?.uhs

  let xsts: { Token: string; DisplayClaims: { xui: { uhs: string; xid?: string }[] } }
  try {
    xsts = await postJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    })
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) {
      const code = /"XErr"\s*:\s*(\d+)/.exec(e.body)?.[1] ?? ''
      throw new AuthError(XSTS_ERRORS[code] ?? `Xbox security token refused (XErr ${code || 'unknown'})`, `xsts_${code}`)
    }
    throw new AuthError('Xbox security token request failed', 'xsts')
  }

  let mc: { access_token: string; expires_in: number }
  try {
    mc = await postJson('https://api.minecraftservices.com/authentication/login_with_xbox', { identityToken: `XBL3.0 x=${uhs};${xsts.Token}` })
  } catch (e) {
    if (e instanceof HttpError && e.status === 403) {
      throw new AuthError(
        'Minecraft refused this app registration. New Azure apps must be approved for the Minecraft API first (see docs/SETUP.md).',
        'app_not_approved'
      )
    }
    if (e instanceof HttpError && e.status === 429) throw new AuthError('Too many sign-in attempts. Wait a minute and try again.', 'rate_limited')
    throw new AuthError('Minecraft sign-in failed', 'mc_login')
  }

  const auth = { Authorization: `Bearer ${mc.access_token}` }
  const profile = await getProfile(mc.access_token)
  if (!profile) {
    const ent = await getJson<{ items?: { name: string }[] }>('https://api.minecraftservices.com/entitlements/mcstore', { headers: auth }).catch(() => ({ items: [] }))
    const owns = (ent.items ?? []).some((i) => i.name === 'game_minecraft' || i.name === 'product_minecraft')
    throw new AuthError(
      owns
        ? 'This account owns Minecraft but has no Java profile yet. Open minecraft.net to choose a username, then try again.'
        : 'This Microsoft account does not own Minecraft: Java Edition.',
      owns ? 'no_profile' : 'not_owned'
    )
  }
  return {
    accessToken: mc.access_token,
    expiresAt: Date.now() + mc.expires_in * 1000,
    uuid: profile.id,
    name: profile.name,
    xuid: xsts.DisplayClaims.xui[0]?.xid,
    profile
  }
}

/** Who this Microsoft account is on Xbox Live (what Bedrock shows): XUID and gamertag. */
export async function xboxIdentity(msAccessToken: string): Promise<{ xuid?: string; gamertag?: string }> {
  const xbl = await postJson<{ Token: string }>('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT'
  })
  const xsts = await postJson<{ DisplayClaims: { xui: { xid?: string; gtg?: string }[] } }>('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
    RelyingParty: 'http://xboxlive.com',
    TokenType: 'JWT'
  })
  const x = xsts.DisplayClaims.xui[0]
  return { ...(x?.xid ? { xuid: x.xid } : {}), ...(x?.gtg ? { gamertag: x.gtg } : {}) }
}

export async function getProfile(mcAccessToken: string): Promise<McProfile | undefined> {
  const res = await request('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: `Bearer ${mcAccessToken}` }, retries: 1 })
  if (res.status === 404) return undefined
  if (res.status === 401) throw new AuthError('Minecraft session expired', 'mc_expired')
  if (!res.ok) throw new HttpError(res.status, res.url, await res.text())
  return (await res.json()) as McProfile
}
