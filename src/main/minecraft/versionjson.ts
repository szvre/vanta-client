import { release } from 'os'

export interface Rule {
  action: 'allow' | 'disallow'
  os?: { name?: string; arch?: string; version?: string }
  features?: Record<string, boolean>
}

export type Arg = string | { rules?: Rule[]; value: string | string[] }

export interface Artifact {
  path?: string
  sha1?: string
  size?: number
  url: string
}

export interface Library {
  name: string
  downloads?: { artifact?: Artifact; classifiers?: Record<string, Artifact> }
  /** Maven repository base (Fabric / old Forge style) */
  url?: string
  sha1?: string
  size?: number
  natives?: Record<string, string>
  extract?: { exclude?: string[] }
  rules?: Rule[]
  /** old Forge: whether the client needs it */
  clientreq?: boolean
}

export interface VersionJson {
  id: string
  inheritsFrom?: string
  type?: string
  mainClass: string
  minecraftArguments?: string
  arguments?: { game?: Arg[]; jvm?: Arg[] }
  libraries: Library[]
  assetIndex?: { id: string; sha1: string; size: number; totalSize?: number; url: string }
  assets?: string
  downloads?: { client?: Artifact; client_mappings?: Artifact }
  javaVersion?: { component: string; majorVersion: number }
  logging?: { client?: { argument: string; file: { id: string; sha1: string; size: number; url: string }; type: string } }
  releaseTime?: string
  time?: string
  jar?: string
}

export interface Features {
  is_demo_user?: boolean
  has_custom_resolution?: boolean
  has_quick_plays_support?: boolean
  is_quick_play_singleplayer?: boolean
  is_quick_play_multiplayer?: boolean
  is_quick_play_realms?: boolean
}

export const OS_NAME = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux'

export function rulesAllow(rules: Rule[] | undefined, features: Features = {}): boolean {
  if (!rules || rules.length === 0) return true
  let allowed = false
  for (const rule of rules) {
    if (ruleMatches(rule, features)) allowed = rule.action === 'allow'
  }
  return allowed
}

function ruleMatches(rule: Rule, features: Features): boolean {
  if (rule.os) {
    if (rule.os.name && rule.os.name !== OS_NAME) return false
    if (rule.os.arch) {
      const arch = process.arch === 'ia32' ? 'x86' : process.arch === 'arm64' ? 'arm64' : 'x86_64'
      if (rule.os.arch === 'x86' && arch !== 'x86') return false
      if (rule.os.arch === 'arm64' && arch !== 'arm64') return false
      if (rule.os.arch === 'x86_64' && arch !== 'x86_64') return false
    }
    if (rule.os.version) {
      try {
        if (!new RegExp(rule.os.version).test(release())) return false
      } catch {
        return false
      }
    }
  }
  if (rule.features) {
    for (const [k, v] of Object.entries(rule.features)) {
      if (Boolean((features as Record<string, boolean | undefined>)[k]) !== v) return false
    }
  }
  return true
}

/** "group:artifact:version[:classifier][@ext]" -> "group/path/artifact/version/artifact-version[-classifier].ext" */
export function mavenPath(name: string): string {
  let ext = 'jar'
  let coords = name
  const at = coords.indexOf('@')
  if (at >= 0) {
    ext = coords.slice(at + 1)
    coords = coords.slice(0, at)
  }
  const parts = coords.split(':')
  if (parts.length < 3) throw new Error(`Bad library name: ${name}`)
  const [group, artifact, version, classifier] = parts
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${ext}`
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${file}`
}

/** group:artifact[:classifier] identity used to de-duplicate libraries across the inheritance chain. */
export function libraryKey(name: string): string {
  const coords = name.split('@')[0].split(':')
  return [coords[0], coords[1], coords[3] ?? ''].join(':')
}

/**
 * Merges a version with its parents (inheritsFrom). The child wins for scalar fields; library
 * lists are concatenated child-first and de-duplicated so a loader's newer library replaces
 * the vanilla one; argument lists are concatenated parent-first.
 */
export function mergeVersions(child: VersionJson, parent: VersionJson): VersionJson {
  const seen = new Set<string>()
  const libraries: Library[] = []
  for (const lib of [...child.libraries, ...parent.libraries]) {
    const key = libraryKey(lib.name) + (lib.natives ? ':natives' : '')
    if (seen.has(key)) continue
    seen.add(key)
    libraries.push(lib)
  }
  const merged: VersionJson = {
    ...parent,
    ...child,
    libraries,
    inheritsFrom: parent.inheritsFrom,
    assetIndex: child.assetIndex ?? parent.assetIndex,
    assets: child.assets ?? parent.assets,
    downloads: child.downloads ?? parent.downloads,
    javaVersion: child.javaVersion ?? parent.javaVersion,
    logging: child.logging ?? parent.logging,
    jar: child.jar ?? parent.jar ?? parent.id
  }
  if (child.arguments || parent.arguments) {
    merged.arguments = {
      game: [...(parent.arguments?.game ?? []), ...(child.arguments?.game ?? [])],
      jvm: [...(parent.arguments?.jvm ?? []), ...(child.arguments?.jvm ?? [])]
    }
  }
  // old-style loaders replace minecraftArguments entirely
  merged.minecraftArguments = child.minecraftArguments ?? parent.minecraftArguments
  return merged
}

/** Natives classifier for this OS, or undefined if the library has none. */
export function nativesClassifier(lib: Library): string | undefined {
  const c = lib.natives?.[OS_NAME]
  if (!c) return undefined
  return c.replace('${arch}', process.arch === 'ia32' ? '32' : '64')
}

/** Major Java version needed by a version JSON. */
export function requiredJavaMajor(v: VersionJson): number {
  if (v.javaVersion?.majorVersion) return v.javaVersion.majorVersion
  return 8
}

export function javaComponent(v: VersionJson): string {
  return v.javaVersion?.component ?? 'jre-legacy'
}
