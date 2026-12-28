import { useEffect, useState } from 'react'
import { Image as ImageIcon, Settings2, Trash2, Upload } from 'lucide-react'
import type { Instance, PerformanceProfileId, Settings as S } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { cls } from '../lib/format'
import { Modal, Slider, Toggle } from '../components/ui'
import { noClient } from '../lib/client'
import { BlockIcon, BUILTIN_ICONS } from '../components/InstanceIcon'
import { EditInstance } from './EditInstance'

export const HERO_STYLES: { id: Exclude<NonNullable<S['heroStyle']>, 'image'>; name: string }[] = [
  { id: 'glow', name: 'Glow' },
  { id: 'classic', name: 'Classic' },
  { id: 'gradient', name: 'Gradient' },
  { id: 'plain', name: 'Plain' }
]

/** Tells the Home card to reload its picture. */
export const heroImageChanged = (): void => void window.dispatchEvent(new Event('vanta-hero-image'))

/** The Home card's pencil: background, the in-game client for this instance, and instance settings. */
const MODES: { id: PerformanceProfileId | ''; name: string; what: string; tag?: string }[] = [
  { id: 'competitive', name: 'Competitive', tag: 'Most FPS', what: 'High FPS, plus Minecraft gets higher Windows priority so background apps take less time from it.' },
  { id: 'high-fps', name: 'High FPS', what: 'Java memory cleanup tuned for short, even pauses. Measured smoother on servers than the alternatives.' },
  { id: 'balanced', name: 'Balanced', what: "Java's standard memory settings. Good for most PCs and modpacks." },
  { id: 'custom', name: 'Custom', tag: 'Least', what: 'No Vanta tuning: only the Java arguments you set in Instance settings.' },
  { id: '', name: 'Use global', what: 'Follows the performance mode chosen in Settings → Performance.' }
]

export function HomeCard({ inst: initial }: { inst: Instance }) {
  const { settings, saveSettings, closeModal, openModal, run, instances, info, refreshInstances } = useStore()
  // always the latest copy, so switches show what is really saved
  const inst = instances.find((i) => i.id === initial.id) ?? initial
  const [mem, setMem] = useState(inst.memoryMb ?? settings?.defaultMemoryMb ?? 4096)
  useEffect(() => setMem(inst.memoryMb ?? settings?.defaultMemoryMb ?? 4096), [inst.memoryMb, settings?.defaultMemoryMb])
  const total = info?.totalMemoryMb ?? 16384
  const [name, setName] = useState(inst.name)
  useEffect(() => setName(inst.name), [inst.name])
  const save = (patch: Partial<Instance>): void => void run(() => api.updateInstance(inst.id, patch))
  const [img, setImg] = useState<string>()
  const [vantaOk, setVantaOk] = useState<boolean>()
  const style = settings?.heroStyle ?? 'glow'

  useEffect(() => {
    api.getHeroImage().then(setImg).catch(() => undefined)
    api.vantaModSupport(inst.loader, inst.mcVersion).then(setVantaOk).catch(() => setVantaOk(false))
  }, [inst.loader, inst.mcVersion])

  const pick = async (): Promise<void> => {
    const f = await api.pickFile('image')
    if (!f) return
    if (await run(() => api.setHeroImage(f))) {
      setImg(await api.getHeroImage())
      await saveSettings({ heroStyle: 'image' })
      heroImageChanged()
    }
  }
  const remove = async (): Promise<void> => {
    if (await run(() => api.setHeroImage(undefined))) {
      setImg(undefined)
      if (style === 'image') await saveSettings({ heroStyle: 'glow' })
      heroImageChanged()
    }
  }

  return (
    <Modal
      title="Home card"
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={() => openModal(<EditInstance inst={inst} />)}>
            <Settings2 size={15} /> Instance settings
          </button>
          <div className="grow" />
          <button className="btn primary" onClick={closeModal}>
            Done
          </button>
        </>
      }
    >
      <div className="label">Background</div>
      <div className="hero-style-grid">
        {HERO_STYLES.map((h) => (
          <button key={h.id} className={cls('hero-style-card', style === h.id && 'on')} onClick={() => saveSettings({ heroStyle: h.id })}>
            <span className={`hero-style-prev hero-${h.id}`}>
              <span className="hero-orbs" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </span>
            <span className="theme-name">{h.name}</span>
          </button>
        ))}
      </div>
      <div className="hero-image-row">
        <button className={cls('hero-style-card', 'hero-image-card', style === 'image' && 'on')} onClick={() => (img ? saveSettings({ heroStyle: 'image' }) : pick())}>
          <span className="hero-style-prev" style={img ? { backgroundImage: `url(${img})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
            {!img && <ImageIcon size={22} className="hero-image-icon" />}
          </span>
          <span className="theme-name">Your picture</span>
        </button>
        <div className="col" style={{ gap: 8 }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Any PNG, JPEG, WebP or GIF up to 15 MB. It's darkened a little so the text stays readable.
          </span>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={pick}>
              <ImageIcon size={15} /> {img ? 'Change picture' : 'Choose picture'}
            </button>
            {img && (
              <button className="btn ghost" onClick={remove}>
                <Trash2 size={15} /> Remove
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="label" style={{ marginTop: 22 }}>
        This instance
      </div>
      <div className="hc-section">
        <div className="hc-row">
          <span className="hc-k">Name</span>
          <input
            className="input grow"
            value={name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name.trim() !== inst.name && save({ name: name.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </div>
        <div className="hc-row">
          <span className="hc-k">Icon</span>
          <div className="icon-pick">
            {Object.keys(BUILTIN_ICONS).map((k) => (
              <button key={k} className={cls(inst.icon === `builtin:${k}` && 'on')} onClick={() => save({ icon: `builtin:${k}` })}>
                <BlockIcon kind={k} size={28} />
              </button>
            ))}
            <button
              style={{ width: 40, display: 'grid', placeItems: 'center' }}
              title="Use your own image"
              onClick={async () => {
                const f = await api.pickFile('image')
                if (f && (await run(() => api.setInstanceIcon(inst.id, f)))) await refreshInstances()
              }}
            >
              <Upload size={14} className="muted" />
            </button>
          </div>
        </div>
        <div className="hc-row">
          <span className="hc-k">RAM</span>
          <div className="grow" onPointerUp={() => mem !== inst.memoryMb && save({ memoryMb: mem })} onKeyUp={() => mem !== inst.memoryMb && save({ memoryMb: mem })}>
            <Slider value={mem} min={1024} max={Math.max(4096, Math.min(32768, total - 2048))} step={512} onChange={setMem} />
          </div>
          <span className="mono hc-v">{(mem / 1024).toFixed(1)} GB</span>
        </div>
        <div className="hc-row">
          <div className="col grow" style={{ gap: 3 }}>
            <span className="hc-k">Vanta in-game client</span>
            <span className="muted" style={{ fontSize: 12.5 }}>
              {vantaOk === false
                ? noClient(inst.loader, inst.mcVersion, info?.vantaModAvailable)
                : 'Right Shift HUD editor, title screen, Wardrobe and Tab logo. Off: the game starts without it.'}
            </span>
          </div>
          <Toggle on={!!inst.vantaMod && vantaOk !== false} disabled={vantaOk === false} onChange={(v) => save({ vantaMod: v })} />
        </div>
      </div>

      <div className="label" style={{ marginTop: 22 }}>
        Performance mode
      </div>
      <div className="hc-modes">
        {MODES.map((m) => (
          <button key={m.id || 'global'} className={cls('hc-mode', (inst.performanceProfile ?? '') === m.id && 'on')} onClick={() => save({ performanceProfile: m.id || undefined })}>
            <span className="hc-radio" />
            <span className="col" style={{ gap: 2, minWidth: 0 }}>
              <span className="hc-mode-name">
                {m.name}
                {m.tag && <span className="hc-tag">{m.tag}</span>}
              </span>
              <span className="hc-mode-what">{m.what}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
