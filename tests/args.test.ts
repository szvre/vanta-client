import { describe, expect, it } from 'vitest'
import { buildArgs, splitArgs } from '../src/main/minecraft/args'
import type { VersionJson } from '../src/main/minecraft/versionjson'

describe('splitArgs', () => {
  it('honours quotes', () => {
    expect(splitArgs('-Xss2m "-Dfoo=a b"  -Dbar')).toEqual(['-Xss2m', '-Dfoo=a b', '-Dbar'])
    expect(splitArgs(undefined)).toEqual([])
  })
})

describe('buildArgs', () => {
  const v = {
    id: '1.21.11', type: 'release', mainClass: 'net.minecraft.client.main.Main', libraries: [],
    assetIndex: { id: '29' },
    arguments: {
      game: ['--username', '${auth_player_name}', '--assetIndex', '${assets_index_name}', '--accessToken', '${auth_access_token}',
        { rules: [{ action: 'allow', features: { has_custom_resolution: true } }], value: ['--width', '${resolution_width}', '--height', '${resolution_height}'] },
        { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' }],
      jvm: ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}']
    }
  } as unknown as VersionJson
  const ctx = {
    versionName: '1.21.11', gameDir: 'G', assetsRoot: 'A', nativesDir: 'N', librariesDir: 'L', classpath: ['a.jar', 'b.jar'],
    auth: { name: 'Steve', uuid: 'u', accessToken: 'tok', userType: 'msa' as const },
    memoryMb: 4096, extraJvm: ['-Dvanta.launcher=1'], resolution: { width: 1280, height: 720, fullscreen: false },
    launcherName: 'vanta-client', launcherVersion: '1'
  }
  const args = buildArgs(v, ctx)
  it('substitutes placeholders and features', () => {
    expect(args).toContain('Steve')
    expect(args).toContain('29')
    expect(args.join(' ')).toContain('--width 1280 --height 720')
    expect(args).not.toContain('--demo')
    expect(args).toContain('-Xmx4096M')
    expect(args).toContain('-Dvanta.launcher=1')
    expect(args[args.indexOf('-cp') + 1]).toBe(process.platform === 'win32' ? 'a.jar;b.jar' : 'a.jar:b.jar')
  })
  it('puts JVM args before the main class and game args after it', () => {
    const main = args.indexOf('net.minecraft.client.main.Main')
    expect(main).toBeGreaterThan(args.indexOf('-cp'))
    expect(main).toBeLessThan(args.indexOf('--username'))
  })
  it('leaves no unresolved placeholders', () => {
    expect(args.join(' ')).not.toMatch(/\$\{[a-z_]+\}/)
  })
})

describe("the player's own Java settings", () => {
  const ctx = {
    versionName: 'x', gameDir: 'G', assetsRoot: 'A', nativesDir: 'N', librariesDir: 'L', classpath: ['a.jar'],
    auth: { name: 'Steve', uuid: 'u', accessToken: 'tok', userType: 'msa' as const },
    memoryMb: 8192, startMb: 4096, launcherName: 'vanta-client', launcherVersion: '1'
  }
  const made = (...own: string[]): string[] => buildArgs({ id: 'x', type: 'release', mainClass: 'M', libraries: [] } as unknown as VersionJson, { ...ctx, extraJvm: ['-XX:+UseG1GC', ...own] })
  it('replace the ones they would clash with', () => {
    expect(made().slice(0, 3)).toEqual(['-Xmx8192M', '-Xms4096M', '-XX:+UseG1GC'])
    expect(made('-Xmx2G').filter((a) => /^-Xm/.test(a))).toEqual(['-Xmx2G'])
    expect(made('-Xmx2G', '-Xms1G').filter((a) => /^-Xm/.test(a))).toEqual(['-Xmx2G', '-Xms1G'])
    expect(made('-XX:+UseZGC').filter((a) => /Use.*GC$/.test(a))).toEqual(['-XX:+UseZGC'])
  })
})

describe('the start helper', () => {
  const ctx = {
    versionName: 'x', gameDir: 'G', assetsRoot: 'A', nativesDir: 'N', librariesDir: 'L', classpath: ['a.jar'],
    auth: { name: 'Steve', uuid: 'u', accessToken: 'tok', userType: 'msa' as const },
    memoryMb: 4096, extraJvm: [], launcherName: 'vanta-client', launcherVersion: '1', startJar: 'vanta-start.jar'
  }
  const made = (mainClass: string): string => buildArgs({ id: 'x', type: 'release', mainClass, libraries: [] } as unknown as VersionJson, ctx).join(' ')
  it('is used for Fabric only', () => {
    expect(made('net.fabricmc.loader.impl.launch.knot.KnotClient')).toMatch(/vanta-start\.jar.* com\.vantaclient\.start\.Main/)
    expect(made('net.minecraft.client.main.Main')).not.toContain('vanta')
    expect(made('cpw.mods.bootstraplauncher.BootstrapLauncher')).not.toContain('vanta-start')
  })
})
