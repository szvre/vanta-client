import { describe, expect, it } from 'vitest'
import { join, resolve } from 'path'
import { isInside, safeJoin, toFolderName } from '../src/main/core/safepath'

const base = resolve('C:/vanta-test-base')

describe('safeJoin', () => {
  it('joins normal relative paths inside the base', () => {
    expect(safeJoin(base, 'mods/sodium.jar')).toBe(join(base, 'mods', 'sodium.jar'))
    expect(safeJoin(base, 'config\\iris.properties')).toBe(join(base, 'config', 'iris.properties'))
  })
  it.each([
    '../evil.jar',
    'mods/../../evil.jar',
    '/etc/passwd',
    'C:/Windows/System32/x.dll',
    'C:evil',
    '\\\\server\\share\\x',
    'mods/./x.jar',
    'mods/CON',
    'mods/nul.txt',
    'mods/a:b',
    'mods/trailing.',
    'mods/trailing ',
    'a\0b',
    '',
    'x'.repeat(401)
  ])('refuses %j', (p) => {
    expect(() => safeJoin(base, p)).toThrow(/unsafe/i)
  })
})

describe('isInside', () => {
  it('is case-insensitive and exact about prefixes', () => {
    expect(isInside(base, join(base, 'a', 'b'))).toBe(true)
    expect(isInside(base, base.toUpperCase())).toBe(true)
    expect(isInside(base, base + '-other')).toBe(false)
    expect(isInside(base, resolve(base, '..'))).toBe(false)
  })
})

describe('toFolderName', () => {
  it('cleans user-typed names', () => {
    expect(toFolderName('  My: "Pack" / 1.21 ')).toBe('My Pack 1.21')
    expect(toFolderName('con')).toBe('instance')
    expect(toFolderName('...')).toBe('instance')
    expect(toFolderName('a'.repeat(80)).length).toBe(48)
  })
})
