import { useState } from 'react'
import { Gauge } from 'lucide-react'
import type { InstalledMod, Instance } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { Toggle } from './ui'

/**
 * Mods that cost a lot of FPS, with what was measured when each was left out (22 December 2026,
 * i5-12400F + RTX 4060, 1.21.11, a pack with 119 mods, same world and view: 386 FPS with all of
 * them, 850 without; singleplayer, before Vanta Boost). Nothing is switched off by itself.
 */
const HEAVY: { match: RegExp; name: string; what: string; gain: number }[] = [
  { match: /^voxy-\d/i, name: 'Voxy', what: 'far-away terrain', gain: 28 },
  { match: /^xaero(s?minimap|s?worldmap)/i, name: "Xaero's maps", what: 'minimap and world map', gain: 26 },
  { match: /^iris/i, name: 'Iris', what: 'shaders (costs FPS even with shaders off)', gain: 20 },
  { match: /^(healthindicators|partialhearts)/i, name: 'Heart indicators', what: 'hearts above players and mobs', gain: 17 },
  { match: /^naturalmotionblur/i, name: 'Natural Motion Blur', what: 'blur when you turn', gain: 16 }
]

export function FpsCheck({ inst, list }: { inst: Instance; list: InstalledMod[] }) {
  const { run, sessions, settings, saveSettings } = useStore()
  const [busy, setBusy] = useState(false)
  const found = HEAVY.map((h) => ({ ...h, files: list.filter((m) => h.match.test(m.fileName)) })).filter((h) => h.files.length)
  if (!found.length || settings?.fpsTips === false) return null
  const on = found.filter((h) => h.files.some((f) => f.enabled))
  const playing = !!sessions[inst.id] && ['running', 'preparing', 'launching'].includes(sessions[inst.id].status)
  const set = async (files: InstalledMod[], v: boolean) => {
    setBusy(true)
    for (const f of files) if (f.enabled !== v) await run(() => api.setContentEnabled(inst.id, f.fileName, v, 'mod')).catch(() => undefined)
    setBusy(false)
  }
  return (
    <div className="card fps-check">
      <div className="row" style={{ gap: 12 }}>
        <Gauge size={20} />
        <div className="grow" style={{ minWidth: 0 }}>
          <b>{on.length ? `${on.length} mod${on.length > 1 ? 's' : ''} here cost${on.length > 1 ? '' : 's'} a lot of FPS` : 'The heavy mods are off'}</b>
          <div className="hint">{playing ? 'Close the game to change these.' : 'Switch off what you can miss. They stay installed.'}</div>
        </div>
        <button className="btn ghost sm" title="You can bring this back in Settings, Performance" onClick={() => void saveSettings({ fpsTips: false })}>
          Hide
        </button>
        <button className="btn sm" disabled={busy || playing} onClick={() => void set(found.flatMap((h) => h.files), on.length === 0)}>
          {on.length ? 'All off' : 'All on'}
        </button>
      </div>
      <div className="fps-rows">
          {found.map((h) => (
            <div key={h.name} className="row" style={{ gap: 12 }}>
              <div className="grow" style={{ minWidth: 0 }}>
                {h.name} <span className="hint">{h.what}</span>
              </div>
              <span className="chip" title="Measured in singleplayer by leaving out this mod in a pack with 119 mods. Yours can differ.">
                about +{h.gain}% FPS without
              </span>
              <span style={busy || playing ? { pointerEvents: 'none', opacity: 0.5 } : undefined}>
                <Toggle on={h.files.some((f) => f.enabled)} onChange={(v) => void set(h.files, v)} />
              </span>
            </div>
          ))}
      </div>
    </div>
  )
}
