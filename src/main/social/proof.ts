import { createPrivateKey, sign } from 'crypto'

/**
 * Proof of who a player is, signed by Mojang, for the Vanta online service (which can't ask Mojang itself).
 * The access token only ever goes to Mojang: the service gets the certificate's public half, our signature under
 * its one-time challenge, and the signed profile.
 */

export interface SignedProfile {
  value: string
  signature: string
}

async function mojang<T>(url: string, init: RequestInit = {}): Promise<T | undefined> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) })
  if (res.status === 204 || res.status === 404) return undefined
  if (!res.ok) throw new Error(`Mojang answered ${res.status}`)
  return (await res.json()) as T
}

/** A player's name and skin as Mojang signs them. */
export async function signedProfile(uuid: string): Promise<SignedProfile> {
  const p = await mojang<{ properties?: { name: string; value: string; signature?: string }[] }>(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid.replace(/-/g, '')}?unsigned=false`)
  const t = p?.properties?.find((x) => x.name === 'textures')
  if (!t?.signature) throw new Error('Mojang has no profile for this player')
  return { value: t.value, signature: t.signature }
}

export async function profileByName(name: string): Promise<SignedProfile> {
  const p = await mojang<{ id: string }>(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`)
  if (!p?.id) throw new Error(`No Minecraft player is called ${name}`)
  return signedProfile(p.id)
}

/** Mojang labels both keys "RSA", but they are PKCS#8 and SPKI inside. */
const der = (pem: string): Buffer => Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64')

export interface Certificate {
  keyPair: { privateKey: string; publicKey: string }
  publicKeySignatureV2: string
  expiresAt: string
}

/** The player's certificate with the service's challenge signed by it. */
export function certificateProof(c: Certificate, challenge: string): { publicKey: string; signature: string; expiresAt: number; challenge: string } {
  const key = createPrivateKey({ key: der(c.keyPair.privateKey), format: 'der', type: 'pkcs8' })
  return {
    publicKey: der(c.keyPair.publicKey).toString('base64'),
    signature: c.publicKeySignatureV2,
    expiresAt: Date.parse(c.expiresAt),
    challenge: sign('RSA-SHA256', Buffer.from('vanta-online:' + challenge), key).toString('base64')
  }
}

export async function certificate(accessToken: string): Promise<Certificate> {
  const c = await mojang<Certificate>('https://api.minecraftservices.com/player/certificates', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' } })
  if (!c?.keyPair) throw new Error('Mojang gave no player certificate')
  return c
}
