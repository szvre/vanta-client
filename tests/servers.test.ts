import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, utimesSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { gzipSync } from 'zlib'
import { chatText, deleteServer, hideServer, listServers, readMarks, readNbt } from '../src/main/servers'
import { buildArgs } from '../src/main/minecraft/args'
import type { VersionJson } from '../src/main/minecraft/versionjson'

// --- tiny NBT writer for the test fixture (servers.dat layout)
const str = (s: string) => {
  const b = Buffer.from(s, 'utf8')
  const l = Buffer.alloc(2)
  l.writeUInt16BE(b.length)
  return Buffer.concat([l, b])
}
const tagString = (name: string, v: string) => Buffer.concat([Buffer.from([8]), str(name), str(v)])
const tagByte = (name: string, v: number) => Buffer.concat([Buffer.from([1]), str(name), Buffer.from([v])])
const compound = (...tags: Buffer[]) => Buffer.concat([...tags, Buffer.from([0])])
function serversDat(servers: Buffer[]): Buffer {
  const n = Buffer.alloc(4)
  n.writeInt32BE(servers.length)
  const list = Buffer.concat([Buffer.from([9]), str('servers'), Buffer.from([10]), n, ...servers])
  return Buffer.concat([Buffer.from([10]), str(''), compound(list)])
}

describe('servers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vanta-servers-'))
  writeFileSync(
    join(dir, 'servers.dat'),
    serversDat([
      compound(tagString('name', 'Hypixel'), tagString('ip', 'mc.hypixel.net'), tagString('icon', 'AAAA')),
      compound(tagString('name', 'Friends'), tagString('ip', 'friends.example:25570')),
      compound(tagString('name', 'Hidden'), tagString('ip', 'hidden.example'), tagByte('hidden', 1))
    ])
  )
  mkdirSync(join(dir, 'logs'))
  const old = join(dir, 'logs', '2026-12-01-1.log.gz')
  writeFileSync(old, gzipSync('[10:00:00] [Render thread/INFO]: Connecting to friends.example, 25570\n'))
  utimesSync(old, new Date('2026-12-01'), new Date('2026-12-01'))
  writeFileSync(join(dir, 'logs', 'latest.log'), '[12:00:00] [Server Connector #1/INFO]: Connecting to MC.Hypixel.net, 25565\n[12:30:00] Connecting to play.other.org, 25565\n')

  it('reads servers.dat', () => {
    const root = readNbt(Buffer.from(serversDat([compound(tagString('ip', 'a.b'))])))
    expect((root.servers as { ip: string }[])[0].ip).toBe('a.b')
  })

  it('lists saved and recently joined servers, newest first, without hidden ones', () => {
    const l = listServers(dir)
    expect(l.map((s) => s.address)).toEqual(['mc.hypixel.net', 'play.other.org', 'friends.example:25570'])
    expect(l[0].icon).toBe('data:image/png;base64,AAAA')
    expect(l[0].saved).toBe(true)
    expect(l[1].saved).toBe(false)
    expect(l[2].lastJoined).toBe(new Date('2026-12-01').getTime())
  })

  it('hides a server and shows it again', () => {
    hideServer(dir, 'MC.hypixel.net', true)
    expect(listServers(dir, readMarks(dir)).filter((s) => s.hidden).map((s) => s.address)).toEqual(['mc.hypixel.net'])
    hideServer(dir, 'mc.hypixel.net', false)
    expect(listServers(dir, readMarks(dir)).some((s) => s.hidden)).toBe(false)
  })

  it('deletes a server from servers.dat and leaves the others byte for byte', () => {
    const others = [compound(tagString('name', 'Friends'), tagString('ip', 'friends.example:25570')), compound(tagString('name', 'Hidden'), tagString('ip', 'hidden.example'), tagByte('hidden', 1))]
    deleteServer(dir, dir, 'mc.hypixel.net')
    expect(readFileSync(join(dir, 'servers.dat')).equals(serversDat(others))).toBe(true)
    deleteServer(dir, dir, 'play.other.org') // only known from the log
    const addresses = (): string[] => listServers(dir, readMarks(dir)).map((s) => s.address)
    expect(addresses()).toEqual(['friends.example:25570'])
    // joined again later: it is back
    writeFileSync(join(dir, 'logs', 'later.log'), 'Connecting to play.other.org, 25565\n')
    utimesSync(join(dir, 'logs', 'later.log'), new Date(Date.now() + 5000), new Date(Date.now() + 5000))
    expect(addresses()).toContain('play.other.org')
  })

  it('flattens MOTD text', () => {
    expect(chatText({ text: '§aHello ', extra: [{ text: 'world' }, '§l!'] })).toBe('Hello world!')
  })
})

describe('quick join arguments', () => {
  const ctx = {
    versionName: 'x', gameDir: 'G', assetsRoot: 'A', nativesDir: 'N', librariesDir: 'L', classpath: ['a.jar'],
    auth: { name: 'Steve', uuid: 'u', accessToken: 'tok', userType: 'msa' as const },
    memoryMb: 2048, extraJvm: [], launcherName: 'vanta-client', launcherVersion: '1'
  }
  it('uses --quickPlayMultiplayer on 1.20+', () => {
    const v = {
      id: '1.21.11', mainClass: 'M', libraries: [],
      arguments: { game: ['--username', '${auth_player_name}', { rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] }], jvm: ['-cp', '${classpath}'] }
    } as unknown as VersionJson
    const a = buildArgs(v, { ...ctx, quickPlayServer: 'play.example.net:25570' })
    expect(a.slice(a.indexOf('--quickPlayMultiplayer'), a.indexOf('--quickPlayMultiplayer') + 2)).toEqual(['--quickPlayMultiplayer', 'play.example.net:25570'])
    expect(a).not.toContain('--server')
    expect(buildArgs(v, ctx)).not.toContain('--quickPlayMultiplayer')
  })
  it('uses --server/--port on old versions', () => {
    const v = { id: '1.8.9', mainClass: 'M', libraries: [], minecraftArguments: '--username ${auth_player_name}' } as unknown as VersionJson
    const a = buildArgs(v, { ...ctx, quickPlayServer: 'old.example' })
    expect(a.slice(-4)).toEqual(['--server', 'old.example', '--port', '25565'])
  })
})
