// Checks what Mojang has signed for a player, without asking Mojang:
//  - the player certificate (the key pair every player gets for signed chat): this player's key belongs to this account
//  - the signed profile (what servers get to show a skin): this account has this name and skin

import { createPublicKey, verify } from 'node:crypto'

const spki = (b64) => createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' })
const text = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max
const DAY = 864e5

export function createProofs({ profileKeys, certificateKeys }) {
  const profile = profileKeys.map(spki)
  const certificate = certificateKeys.map(spki)
  const signedBy = (keys, data, signature) => keys.some((k) => verify('RSA-SHA1', data, k, Buffer.from(signature, 'base64')))

  return {
    /** { value, signature } -> { id, name, skinUrl }, or undefined when it isn't Mojang's or is too old. */
    profile(p, now = Date.now()) {
      try {
        if (!text(p?.value, 8192) || !text(p?.signature, 2048) || !signedBy(profile, Buffer.from(p.value), p.signature)) return undefined
        const t = JSON.parse(Buffer.from(p.value, 'base64').toString('utf8'))
        if (!(Math.abs(now - t.timestamp) < DAY)) return undefined // an old one may hold a name that is somebody else's now
        const url = t.textures?.SKIN?.url
        return { id: t.profileId, name: t.profileName, skinUrl: typeof url === 'string' && url.startsWith('http://textures.minecraft.net/') ? url.replace('http://', 'https://') : undefined }
      } catch {
        return undefined
      }
    },
    /** Whether the caller holds the key Mojang gave to this account: { publicKey, signature, expiresAt } and our challenge signed with it. */
    owns(id, c, challenge, now = Date.now()) {
      try {
        if (!text(c?.publicKey, 2048) || !text(c?.signature, 2048) || !text(c?.challenge, 2048) || !(c.expiresAt > now)) return false
        const key = Buffer.from(c.publicKey, 'base64')
        const head = Buffer.alloc(24)
        Buffer.from(id.replace(/-/g, ''), 'hex').copy(head)
        head.writeBigInt64BE(BigInt(c.expiresAt), 16)
        if (!signedBy(certificate, Buffer.concat([head, key]), c.signature)) return false
        return verify('RSA-SHA256', Buffer.from('vanta-online:' + challenge), spki(c.publicKey), Buffer.from(c.challenge, 'base64'))
      } catch {
        return false
      }
    }
  }
}
