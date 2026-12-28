import { describe, expect, it } from 'vitest'
import { keepOrder, pickInstance } from '../src/shared/order'

const list = (...ids: string[]) => ids.map((id) => ({ id }))
describe('instance list', () => {
  it('stays in place when another instance was played', () => {
    expect(keepOrder(['a', 'b', 'c'], list('c', 'a', 'b')).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
  it('puts new ones on top and drops deleted ones', () => {
    expect(keepOrder(['a', 'b'], list('new', 'b')).map((x) => x.id)).toEqual(['new', 'b'])
    expect(keepOrder([], list('x', 'y')).map((x) => x.id)).toEqual(['x', 'y'])
  })
  it('selects the current one, then the default, then the last used', () => {
    expect(pickInstance(['a', 'b', 'c'], 'b', 'c')).toBe('b')
    expect(pickInstance(['a', 'b', 'c'], undefined, undefined, 'c')).toBe('c')
    expect(pickInstance(['a', 'b'], 'gone', undefined)).toBe('a')
    expect(pickInstance([], 'a')).toBeUndefined()
  })
})
