/** Fabric's version rules, as written in the "depends" and "breaks" parts of fabric.mod.json. */

interface Ver {
  nums: number[]
  /** parts after the dash ("beta.2"); undefined = a finished version */
  pre?: string[]
}

export function parseVersion(s: string): Ver | undefined {
  const m = /^v?(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(s.trim())
  return m ? { nums: m[1].split('.').map(Number), pre: m[2]?.split('.') } : undefined
}

export function compareVersions(a: Ver, b: Ver): number {
  for (let i = 0; i < Math.max(a.nums.length, b.nums.length); i++) {
    const d = (a.nums[i] ?? 0) - (b.nums[i] ?? 0)
    if (d) return Math.sign(d)
  }
  if (!a.pre && !b.pre) return 0
  if (!a.pre) return 1
  if (!b.pre) return -1
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i]
    const y = b.pre[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny && +x !== +y) return Math.sign(+x - +y)
    if (nx !== ny) return nx ? -1 : 1
    if (!nx && x !== y) return x < y ? -1 : 1
  }
  return 0
}

function one(rule: string, raw: string, v: Ver | undefined): boolean | undefined {
  if (rule === '*' || rule === '') return true
  const m = /^(>=|<=|>|<|=|~|\^)?\s*(.+)$/.exec(rule)!
  const op = m[1] ?? '='
  const wild = /^(\d+(?:\.\d+)*)\.[xX*]$/.exec(m[2])
  if (wild && v && op === '=') return wild[1].split('.').every((n, i) => (v.nums[i] ?? 0) === +n)
  const want = parseVersion(m[2].replace(/-$/, '-0')) // "<1.22-" means before the first test version of 1.22
  if (!want || !v) return op === '=' ? (m[2] === raw ? true : undefined) : undefined
  const c = compareVersions(v, want)
  switch (op) {
    case '>=':
      return c >= 0
    case '<=':
      return c <= 0
    case '>':
      return c > 0
    case '<':
      return c < 0
    case '~':
      return c >= 0 && v.nums[0] === want.nums[0] && (v.nums[1] ?? 0) === (want.nums[1] ?? 0)
    case '^':
      return c >= 0 && v.nums[0] === want.nums[0]
    default:
      return c === 0
  }
}

/**
 * Whether a mod's version fits a rule. Undefined when either can't be read: then nothing should be
 * changed because of it. A list means "any of these", a space inside one means "and".
 */
export function fits(rule: string | string[], version: string): boolean | undefined {
  const v = parseVersion(version)
  let unsure = false
  for (const r of Array.isArray(rule) ? rule : [rule]) {
    const all = String(r).trim().split(/\s+/).map((x) => one(x, version, v))
    if (all.every((x) => x === true)) return true
    if (!all.includes(false)) unsure = true
  }
  return unsure ? undefined : false
}
