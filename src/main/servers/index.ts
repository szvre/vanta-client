import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { gunzipSync } from 'zlib'
import { Socket } from 'net'
import { resolveSrv } from 'dns/promises'
import type { ServerEntry, ServerStatus } from '@shared/types'

// ---------------------------------------------------------------- servers.dat (uncompressed NBT)

type Nbt = string | number | bigint | Nbt[] | { [k: string]: Nbt } | Uint8Array | Int32Array

/** Minimal reader for the uncompressed NBT that Minecraft writes to servers.dat. */
export function readNbt(buf: Buffer, onList?: (name: string, countAt: number, items: [number, number][]) => void): Record<string, Nbt> {
  let o = 0
  const u8 = () => buf.readUInt8(o++)
  const i16 = () => ((o += 2), buf.readInt16BE(o - 2))
  const u16 = () => ((o += 2), buf.readUInt16BE(o - 2))
  const i32 = () => ((o += 4), buf.readInt32BE(o - 4))
  const str = () => {
    const n = u16()
    o += n
    return buf.toString('utf8', o - n, o)
  }
  const payload = (t: number, tag = ''): Nbt => {
    switch (t) {
      case 1: return buf.readInt8(o++)
      case 2: return i16()
      case 3: return i32()
      case 4: return ((o += 8), buf.readBigInt64BE(o - 8))
      case 5: return ((o += 4), buf.readFloatBE(o - 4))
      case 6: return ((o += 8), buf.readDoubleBE(o - 8))
      case 7: { const n = i32(); o += n; return new Uint8Array(buf.subarray(o - n, o)) }
      case 8: return str()
      case 9: {
        const et = u8()
        const n = i32()
        const at = o - 4
        const out: Nbt[] = []
        const items: [number, number][] = []
        for (let i = 0; i < n; i++) {
          const from = o
          out.push(payload(et))
          items.push([from, o])
        }
        onList?.(tag, at, items)
        return out
      }
      case 10: {
        const obj: Record<string, Nbt> = {}
        for (;;) {
          const ct = u8()
          if (ct === 0) return obj
          const name = str()
          obj[name] = payload(ct, name)
        }
      }
      case 11: { const n = i32(); const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = i32(); return a }
      case 12: { const n = i32(); const a: Nbt[] = []; for (let i = 0; i < n; i++) a.push(((o += 8), buf.readBigInt64BE(o - 8))); return a }
      default: throw new Error(`Bad NBT tag ${t}`)
    }
  }
  if (buf.length === 0) return {}
  const rootType = u8()
  if (rootType !== 10) throw new Error('servers.dat is not an NBT compound')
  str() // root name
  return payload(10) as Record<string, Nbt>
}

function savedServers(gameDir: string): { name: string; address: string; icon?: string }[] {
  const f = join(gameDir, 'servers.dat')
  if (!existsSync(f)) return []
  try {
    const root = readNbt(readFileSync(f))
    const list = (root.servers as Record<string, Nbt>[] | undefined) ?? []
    return list
      .filter((s) => typeof s.ip === 'string' && (s.ip as string).trim() && !s.hidden)
      .map((s) => ({
        name: typeof s.name === 'string' && s.name.trim() ? (s.name as string) : (s.ip as string),
        address: (s.ip as string).trim(),
        icon: typeof s.icon === 'string' && s.icon ? `data:image/png;base64,${s.icon}` : undefined
      }))
  } catch {
    return []
  }
}

/** servers.dat without every entry `drop` picks. Byte for byte the same apart from that. */
export function withoutServers(buf: Buffer, drop: (ip: string) => boolean): Buffer {
  let at = 0
  let items: [number, number][] = []
  const root = readNbt(buf, (name, countAt, list) => {
    if (name === 'servers') [at, items] = [countAt, list]
  })
  const list = (root.servers as Record<string, Nbt>[] | undefined) ?? []
  const keep = items.filter((_, i) => !(typeof list[i].ip === 'string' && drop(list[i].ip as string)))
  if (keep.length === items.length) return buf
  const count = Buffer.alloc(4)
  count.writeInt32BE(keep.length)
  return Buffer.concat([buf.subarray(0, at), count, ...keep.map(([a, b]) => buf.subarray(a, b)), buf.subarray(items.at(-1)![1])])
}

// ---------------------------------------------------------------- hidden and deleted servers

/** What the launcher remembers about an instance's servers. */
interface Marks {
  hidden: string[]
  /** address -> when it was deleted. Joins before that (from the logs) don't bring it back. */
  deleted: Record<string, number>
}
const marksFile = (instanceDir: string): string => join(instanceDir, '.vanta', 'servers.json')

export function readMarks(instanceDir: string): Marks {
  try {
    const m = JSON.parse(readFileSync(marksFile(instanceDir), 'utf8')) as Partial<Marks>
    return { hidden: Array.isArray(m.hidden) ? m.hidden : [], deleted: m.deleted ?? {} }
  } catch {
    return { hidden: [], deleted: {} }
  }
}

function writeMarks(instanceDir: string, m: Marks): void {
  const f = marksFile(instanceDir)
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, JSON.stringify(m))
}

const keyOf = (address: string): string => {
  const { host, port } = splitAddress(address)
  return normalise(host, port)
}

export function hideServer(instanceDir: string, address: string, hide: boolean): void {
  const m = readMarks(instanceDir)
  const key = keyOf(address)
  m.hidden = m.hidden.filter((x) => x !== key)
  if (hide) m.hidden.push(key)
  writeMarks(instanceDir, m)
}

export function deleteServer(gameDir: string, instanceDir: string, address: string): void {
  const key = keyOf(address)
  const f = join(gameDir, 'servers.dat')
  if (existsSync(f)) {
    const was = readFileSync(f)
    const now = withoutServers(was, (ip) => keyOf(ip) === key)
    if (now !== was) {
      copyFileSync(f, join(gameDir, 'servers.dat_old')) // Minecraft keeps the last list there too
      writeFileSync(`${f}.vanta-new`, now)
      renameSync(`${f}.vanta-new`, f)
    }
  }
  const m = readMarks(instanceDir)
  m.hidden = m.hidden.filter((x) => x !== key)
  m.deleted[key] = Date.now()
  writeMarks(instanceDir, m)
}

// ---------------------------------------------------------------- recent joins from the game logs

const CONNECT = /Connecting to ([^,\s]+), (\d+)/g

/** "host:port" -> last time the game connected to it, read from the instance's logs. */
export function recentJoins(gameDir: string, maxFiles = 40): Map<string, number> {
  const out = new Map<string, number>()
  const dir = join(gameDir, 'logs')
  if (!existsSync(dir)) return out
  const files = readdirSync(dir)
    .filter((f) => /\.log(\.gz)?$/.test(f) && !f.startsWith('debug'))
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(0, maxFiles)
  for (const { f, t } of files) {
    let text: string
    try {
      const raw = readFileSync(join(dir, f))
      text = (f.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')
    } catch {
      continue
    }
    for (const m of text.matchAll(CONNECT)) {
      const key = normalise(m[1], Number(m[2]))
      if ((out.get(key) ?? 0) < t) out.set(key, t)
    }
  }
  return out
}

function normalise(host: string, port?: number): string {
  const h = host.toLowerCase().replace(/\.$/, '')
  return port && port !== 25565 ? `${h}:${port}` : h
}

function splitAddress(address: string): { host: string; port?: number } {
  const m = /^\[?([^\]]+?)\]?(?::(\d{1,5}))?$/.exec(address.trim())
  if (!m) return { host: address.trim() }
  return { host: m[1], port: m[2] ? Number(m[2]) : undefined }
}

/** Saved servers plus servers joined recently, newest first. */
export function listServers(gameDir: string, marks: Marks = { hidden: [], deleted: {} }): ServerEntry[] {
  const joins = recentJoins(gameDir)
  const entries: ServerEntry[] = []
  const seen = new Set<string>()
  savedServers(gameDir).forEach((s, i) => {
    const { host, port } = splitAddress(s.address)
    const key = normalise(host, port)
    if (seen.has(key)) return
    seen.add(key)
    entries.push({ name: s.name, address: s.address, icon: s.icon, lastJoined: joins.get(key), saved: true, order: i })
  })
  for (const [key, t] of joins) {
    if (seen.has(key) || t <= (marks.deleted[key] ?? 0)) continue
    seen.add(key)
    entries.push({ name: key, address: key, lastJoined: t, saved: false, order: 1e6 })
  }
  for (const e of entries) if (marks.hidden.includes(keyOf(e.address))) e.hidden = true
  return entries.sort((a, b) => (b.lastJoined ?? 0) - (a.lastJoined ?? 0) || a.order - b.order)
}

// ---------------------------------------------------------------- server list ping

function varint(n: number): Buffer {
  const out: number[] = []
  let v = n >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}

function packet(id: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat([varint(id), ...parts])
  return Buffer.concat([varint(body.length), body])
}

function readVarint(buf: Buffer, off: number): [number, number] | undefined {
  let v = 0
  for (let i = 0; i < 5; i++) {
    if (off + i >= buf.length) return undefined
    const b = buf[off + i]
    v |= (b & 0x7f) << (7 * i)
    if (!(b & 0x80)) return [v >>> 0, i + 1]
  }
  throw new Error('Bad VarInt')
}

/** Flattens a chat component (string or JSON text) to plain text. */
export function chatText(c: unknown): string {
  if (typeof c === 'string') return c.replace(/§./g, '')
  if (!c || typeof c !== 'object') return ''
  const o = c as { text?: string; translate?: string; extra?: unknown[] }
  return (o.text ?? o.translate ?? '').replace(/§./g, '') + (o.extra ?? []).map(chatText).join('')
}

async function resolve(host: string, port?: number): Promise<{ host: string; port: number }> {
  if (port) return { host, port }
  if (!/^[\d.]+$/.test(host) && host.includes('.')) {
    try {
      const srv = await resolveSrv(`_minecraft._tcp.${host}`)
      if (srv[0]) return { host: srv[0].name, port: srv[0].port }
    } catch {
      /* no SRV record: use the default port */
    }
  }
  return { host, port: 25565 }
}

/** Minecraft's own server list ping (status + latency), as the multiplayer screen does it. */
export async function pingServer(address: string, timeoutMs = 5000): Promise<ServerStatus> {
  const { host: rawHost, port: rawPort } = splitAddress(address)
  const { host, port } = await resolve(rawHost, rawPort)
  return new Promise<ServerStatus>((done) => {
    const sock = new Socket()
    let buf = Buffer.alloc(0)
    let status: ServerStatus | undefined
    let sentPing = 0
    const finish = (s: ServerStatus) => {
      clearTimeout(timer)
      sock.destroy()
      done(s)
    }
    const timer = setTimeout(() => finish(status ?? { online: false, error: 'No answer (timed out)' }), timeoutMs)
    sock.on('error', (e) => finish(status ?? { online: false, error: (e as NodeJS.ErrnoException).code === 'ENOTFOUND' ? 'Address not found' : 'Offline or unreachable' }))
    sock.connect(port, host, () => {
      const hostBuf = Buffer.from(rawHost, 'utf8')
      const portBuf = Buffer.alloc(2)
      portBuf.writeUInt16BE(port)
      sock.write(packet(0x00, varint(767), varint(hostBuf.length), hostBuf, portBuf, varint(1)))
      sock.write(packet(0x00))
    })
    const read = (d: Buffer): void => {
      buf = Buffer.concat([buf, d])
      if (buf.length > 1 << 20) throw new Error('Too long for a server status')
      for (;;) {
        const len = readVarint(buf, 0)
        if (!len || buf.length < len[1] + len[0]) return
        const body = buf.subarray(len[1], len[1] + len[0])
        buf = buf.subarray(len[1] + len[0])
        const id = readVarint(body, 0)
        if (!id) return
        if (id[0] === 0x00 && !status) {
          const slen = readVarint(body, id[1])
          if (!slen) return
          try {
            const json = JSON.parse(body.toString('utf8', id[1] + slen[1], id[1] + slen[1] + slen[0]))
            status = {
              online: true,
              motd: chatText(json.description).trim(),
              players: json.players?.online,
              maxPlayers: json.players?.max,
              version: typeof json.version?.name === 'string' ? json.version.name.replace(/§./g, '') : undefined,
              favicon: typeof json.favicon === 'string' && json.favicon.startsWith('data:image/png;base64,') ? json.favicon : undefined
            }
          } catch {
            return finish({ online: false, error: 'Bad answer from server' })
          }
          const payload = Buffer.alloc(8)
          payload.writeBigInt64BE(BigInt(Date.now()))
          sentPing = Date.now()
          sock.write(packet(0x01, payload))
        } else if (id[0] === 0x01 && status) {
          return finish({ ...status, latencyMs: Date.now() - sentPing })
        }
      }
    }
    sock.on('data', (d: Buffer) => {
      try {
        read(d)
      } catch {
        finish(status ?? { online: false, error: 'Bad answer from server' }) // something else listens there
      }
    })
    sock.on('close', () => finish(status ?? { online: false, error: 'Offline or unreachable' }))
  })
}
