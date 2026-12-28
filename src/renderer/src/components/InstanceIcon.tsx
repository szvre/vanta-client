import type { Instance } from '@shared/types'
import { useStore } from '../lib/store'

/** Built-in instance icons: a small isometric block per theme. */
export const BUILTIN_ICONS: Record<string, { top: string; left: string; right: string; label: string }> = {
  grass: { top: '#5fa63b', left: '#7a5638', right: '#5d412a', label: 'Grass' },
  stone: { top: '#8f8f96', left: '#6d6d74', right: '#55555b', label: 'Stone' },
  diamond: { top: '#6ff1e6', left: '#36b9b0', right: '#23857e', label: 'Diamond' },
  redstone: { top: '#ff4d4d', left: '#b71c1c', right: '#861313', label: 'Redstone' },
  gold: { top: '#ffd84a', left: '#d4a21b', right: '#a07612', label: 'Gold' },
  nether: { top: '#9c3a3a', left: '#6e2323', right: '#521919', label: 'Nether' },
  end: { top: '#e9eaa8', left: '#b9ba7c', right: '#8f905d', label: 'End' },
  amethyst: { top: '#b48cf2', left: '#7e57c2', right: '#5e3f99', label: 'Amethyst' },
  pack: { top: 'var(--accent)', left: 'color-mix(in srgb, var(--accent) 70%, black)', right: 'color-mix(in srgb, var(--accent) 50%, black)', label: 'Pack' }
}

export function BlockIcon({ kind, size = 40 }: { kind: string; size?: number }) {
  const c = BUILTIN_ICONS[kind] ?? BUILTIN_ICONS.grass
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <rect x="0" y="0" width="40" height="40" style={{ rx: 'calc(10px * var(--round))' }} fill="var(--panel-3)" />
      <g transform="translate(20 21)">
        <path d="M0 -12 L11 -6 L0 0 L-11 -6 Z" fill={c.top} />
        <path d="M-11 -6 L0 0 L0 12 L-11 6 Z" fill={c.left} />
        <path d="M11 -6 L0 0 L0 12 L11 6 Z" fill={c.right} />
        <path d="M0 -12 L11 -6 L0 0 L-11 -6 Z" fill="white" opacity="0.08" />
      </g>
    </svg>
  )
}

export function InstanceIcon({ inst, size = 40 }: { inst: Instance; size?: number }) {
  const { icons } = useStore()
  const custom = icons[inst.id]
  if (custom) return <img src={custom} width={size} height={size} style={{ borderRadius: `calc(${size / 4}px * var(--round))`, objectFit: 'cover', flex: 'none', imageRendering: 'auto' }} alt="" />
  const kind = inst.icon?.startsWith('builtin:') ? inst.icon.slice(8) : 'grass'
  return (
    <div style={{ flex: 'none', width: size, height: size }}>
      <BlockIcon kind={kind} size={size} />
    </div>
  )
}
