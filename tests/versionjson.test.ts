import { describe, expect, it } from 'vitest'
import { libraryKey, mavenPath, mergeVersions, OS_NAME, rulesAllow, type VersionJson } from '../src/main/minecraft/versionjson'

describe('rulesAllow', () => {
  it('allows when there are no rules', () => expect(rulesAllow(undefined)).toBe(true))
  it('applies the last matching rule', () => {
    const rules = [{ action: 'allow' as const }, { action: 'disallow' as const, os: { name: OS_NAME } }]
    expect(rulesAllow(rules)).toBe(false)
    expect(rulesAllow([{ action: 'allow', os: { name: 'some-other-os' } }])).toBe(false)
  })
  it('checks features', () => {
    const r = [{ action: 'allow' as const, features: { has_custom_resolution: true } }]
    expect(rulesAllow(r, {})).toBe(false)
    expect(rulesAllow(r, { has_custom_resolution: true })).toBe(true)
  })
})

describe('maven coordinates', () => {
  it('builds paths with classifier and extension', () => {
    expect(mavenPath('net.fabricmc:fabric-loader:0.20.1')).toBe('net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar')
    expect(mavenPath('org.lwjgl:lwjgl:3.3.3:natives-windows')).toBe('org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar')
    expect(mavenPath('de.oceanlabs.mcp:mcp_config:1.20.1@zip')).toBe('de/oceanlabs/mcp/mcp_config/1.20.1/mcp_config-1.20.1.zip')
    expect(() => mavenPath('bad')).toThrow()
  })
  it('ignores the version in library identity', () => {
    expect(libraryKey('org.ow2.asm:asm:9.6')).toBe(libraryKey('org.ow2.asm:asm:9.8'))
    expect(libraryKey('org.lwjgl:lwjgl:3.3.3:natives-windows')).not.toBe(libraryKey('org.lwjgl:lwjgl:3.3.3'))
  })
})

describe('mergeVersions', () => {
  const parent: VersionJson = {
    id: '1.21.11', type: 'release', mainClass: 'net.minecraft.client.main.Main',
    libraries: [{ name: 'org.ow2.asm:asm:9.6' }, { name: 'com.mojang:brigadier:1.3.10' }],
    arguments: { game: ['--username', '${auth_player_name}'], jvm: ['-cp', '${classpath}'] },
    assetIndex: { id: '29', sha1: 'x', size: 1, url: 'https://piston-meta.mojang.com/x', totalSize: 1 },
    javaVersion: { component: 'java-runtime-delta', majorVersion: 21 }
  } as VersionJson
  const child: VersionJson = {
    id: 'fabric-loader-0.20.1-1.21.11', inheritsFrom: '1.21.11', type: 'release', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'org.ow2.asm:asm:9.8' }, { name: 'net.fabricmc:fabric-loader:0.20.1' }],
    arguments: { game: [], jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '] }
  } as VersionJson

  it('lets the loader replace vanilla libraries and keeps the rest', () => {
    const m = mergeVersions(child, parent)
    const names = m.libraries.map((l) => l.name)
    expect(names).toContain('org.ow2.asm:asm:9.8')
    expect(names).not.toContain('org.ow2.asm:asm:9.6')
    expect(names).toContain('com.mojang:brigadier:1.3.10')
    expect(m.mainClass).toBe(child.mainClass)
    expect(m.assetIndex?.id).toBe('29')
    expect(m.javaVersion?.majorVersion).toBe(21)
    expect(m.jar).toBe('1.21.11')
    expect(m.arguments?.jvm).toEqual(['-cp', '${classpath}', '-DFabricMcEmu= net.minecraft.client.main.Main '])
  })
})
