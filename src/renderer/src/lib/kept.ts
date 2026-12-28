import { useEffect, useState } from 'react'

const kept = new Map<string, unknown>()

/**
 * useState whose last value is still there when the page is opened again: it shows at once what it showed
 * before while the newest is being read, so nothing jumps or flashes on every visit.
 */
export function useKept<T>(key: string, initial: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [v, set] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial))
  useEffect(() => void kept.set(key, v), [key, v])
  return [v, set]
}
