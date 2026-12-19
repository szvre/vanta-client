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
