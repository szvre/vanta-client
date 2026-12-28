import { useEffect, useState } from 'react'
import { ArrowUpCircle, FolderOpen, Upload } from 'lucide-react'
import type { Instance, JavaInstall, PerformanceProfileId } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { cls, duration, loaderLine } from '../lib/format'
import { Modal, Seg, Slider, Toggle } from '../components/ui'
import { noClient } from '../lib/client'
import { UpgradeInstance } from './UpgradeInstance'
import { BlockIcon, BUILTIN_ICONS, InstanceIcon } from '../components/InstanceIcon'

export function EditInstance({ inst }: { inst: Instance }) {
  const { closeModal, openModal, info, run, notify, refreshInstances, settings } = useStore()
  const [name, setName] = useState(inst.name)
  const [mem, setMem] = useState(inst.memoryMb ?? settings?.defaultMemoryMb ?? 4096)
  const [jvm, setJvm] = useState(inst.jvmArgs ?? '')
  const [java, setJava] = useState(inst.javaPath ?? '')
  const [javas, setJavas] = useState<JavaInstall[]>([])
  const [res, setRes] = useState(inst.resolution ?? settings?.defaultResolution ?? { width: 1280, height: 720, fullscreen: false })
  const [vanta, setVanta] = useState(inst.vantaMod)
  const [vantaOk, setVantaOk] = useState<boolean>()
  const [profile, setProfile] = useState<PerformanceProfileId | ''>(inst.performanceProfile ?? '')
  const [icon, setIcon] = useState(inst.icon ?? 'builtin:grass')

  useEffect(() => {
    api.detectJava().then(setJavas).catch(() => undefined)
    api.vantaModSupport(inst.loader, inst.mcVersion).then(setVantaOk).catch(() => undefined)
  }, [inst])

  const save = async () => {
    const r = await run(() =>
      api.updateInstance(inst.id, {
        name,
        memoryMb: mem,
        jvmArgs: jvm,
        javaPath: java || undefined,
        resolution: res,
        vantaMod: vanta,
        performanceProfile: profile || undefined,
        icon: icon.startsWith('builtin:') ? icon : inst.icon
      })
    )
    if (r) closeModal()
  }

  const total = info?.totalMemoryMb ?? 16384
  return (
    <Modal
      title="Instance settings"
      onClose={closeModal}
      size="wide"
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="row" style={{ marginBottom: 18, gap: 14 }}>
        <InstanceIcon inst={{ ...inst, icon }} size={52} />
        <div className="grow">
          <div style={{ fontWeight: 650, fontSize: 15 }}>{inst.name}</div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            {loaderLine(inst)}
            {inst.loaderVersion ? ` · loader ${inst.loaderVersion}` : ''} · played {duration(inst.playTime)}
            {inst.source?.name ? ` · from ${inst.source.name}` : ''}
          </div>
        </div>
        <button className="btn" onClick={() => openModal(<UpgradeInstance inst={inst} />)}>
          <ArrowUpCircle size={15} /> Upgrade version
        </button>
      </div>
      <div className="form-grid">
        <div className="field full">
          <label>Name</label>
          <input className="input" value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field full">
          <label>Icon</label>
          <div className="icon-pick">
            {Object.keys(BUILTIN_ICONS).map((k) => (
              <button key={k} className={cls(icon === `builtin:${k}` && 'on')} onClick={() => setIcon(`builtin:${k}`)}>
                <BlockIcon kind={k} size={30} />
              </button>
            ))}
            <button
              style={{ width: 40, display: 'grid', placeItems: 'center' }}
              title="Use your own image"
              onClick={async () => {
                const f = await api.pickFile('image')
                if (f) {
                  const updated = await run(() => api.setInstanceIcon(inst.id, f))
                  if (updated) {
                    setIcon(updated.icon ?? icon)
                    await refreshInstances()
                  }
                }
              }}
            >
              <Upload size={14} className="muted" />
            </button>
          </div>
        </div>
        <div className="field full">
          <div className="row">
            <label className="label grow">Memory</label>
            <span className="mono" style={{ fontSize: 12.5 }}>
              {(mem / 1024).toFixed(1)} GB
            </span>
          </div>
          <Slider value={mem} min={1024} max={Math.max(4096, Math.min(32768, total - 2048))} step={512} onChange={setMem} />
        </div>
        <div className="field">
          <label>Java</label>
          <select className="select" value={java} onChange={(e) => setJava(e.target.value)}>
            <option value="">Automatic (official Mojang runtime)</option>
            {javas.map((j) => (
              <option key={j.path} value={j.path}>
                Java {j.major} · {j.version} ({j.source})
              </option>
            ))}
            {java && !javas.some((j) => j.path === java) && <option value={java}>{java}</option>}
          </select>
          <button
            className="btn ghost sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={async () => {
              const f = await api.pickFile('java')
              if (!f) return
              const probe = await api.probeJava(f)
              if (probe) setJava(f)
              else notify('error', 'That is not a working Java', 'Pick the java.exe or javaw.exe in the bin folder of a Java installation.')
            }}
          >
            <FolderOpen size={13} /> Browse for java.exe
          </button>
        </div>
        <div className="field">
          <label>Window size</label>
          <div className="row" style={{ gap: 6 }}>
            <input className="input" type="number" value={res.width} onChange={(e) => setRes({ ...res, width: Number(e.target.value) || 854 })} />
            <span className="muted">×</span>
            <input className="input" type="number" value={res.height} onChange={(e) => setRes({ ...res, height: Number(e.target.value) || 480 })} />
          </div>
          <div className="row" style={{ marginTop: 4 }}>
            <span className="hint grow">Start in fullscreen</span>
            <Toggle on={res.fullscreen} onChange={(v) => setRes({ ...res, fullscreen: v })} />
          </div>
        </div>
        <div className="field full">
          <label>Performance profile</label>
          <Seg
            value={(profile || 'default') as PerformanceProfileId | 'default'}
            onChange={(v) => setProfile(v === 'default' ? '' : (v as PerformanceProfileId))}
            options={[
              { v: 'competitive', label: 'Competitive' },
              { v: 'high-fps', label: 'High FPS' },
              { v: 'balanced', label: 'Balanced' },
              { v: 'custom', label: 'Custom' },
              { v: 'default', label: 'Use global' }
            ]}
          />
        </div>
        <div className="field full">
          <label>Extra JVM arguments</label>
          <textarea className="input" rows={2} value={jvm} placeholder="-XX:+UseStringDeduplication" onChange={(e) => setJvm(e.target.value)} />
        </div>
        <div className="field full">
          <div className="row">
            <div className="grow">
              <div className="label">Vanta in-game client</div>
              <div className="hint">{vantaOk === false ? noClient(inst.loader, inst.mcVersion, info?.vantaModAvailable) : 'Right Shift opens the Vanta menu and HUD editor in game.'}</div>
            </div>
            <Toggle on={vanta && !!vantaOk} disabled={!vantaOk} onChange={setVanta} />
          </div>
        </div>
      </div>
    </Modal>
  )
}
