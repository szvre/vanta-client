import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpCircle, ChevronRight, Download, FileArchive, FolderOpen, Package, Search, Sparkles, Upload, Wand2 } from 'lucide-react'
import type { Instance, JavaInstall, Loader, LoaderVersion, McVersion, ModrinthSearchHit } from '@shared/types'
import type { PackPreview } from '@shared/api'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { ago, cls, compact, loaderLine } from '../lib/format'
import { Empty, Modal, Notice, Slider, Toggle } from '../components/ui'
import { noClient } from '../lib/client'
import { BlockIcon, BUILTIN_ICONS, InstanceIcon } from '../components/InstanceIcon'
import { UpgradeInstance } from './UpgradeInstance'

type Step = 'choose' | 'scratch' | 'pack' | 'upgrade'

export function CreateInstance() {
  const { closeModal, instances } = useStore()
  const [step, setStep] = useState<Step>('choose')
  const [old, setOld] = useState<Instance>()
  const back = (
    <button className="icon-btn" onClick={() => setStep('choose')} aria-label="Back">
      <ArrowLeft size={17} />
    </button>
  )
  if (step === 'scratch') return <Scratch back={back} />
  if (step === 'pack') return <PackImport back={back} />
  if (step === 'upgrade' && old)
    return (
      <UpgradeInstance
        inst={old}
        back={
          <button className="icon-btn" onClick={() => setOld(undefined)} aria-label="Back">
            <ArrowLeft size={17} />
          </button>
        }
      />
    )
  if (step === 'upgrade') return <PickOld back={back} pick={setOld} />
  return (
    <Modal title="New instance" onClose={closeModal} size="wide">
      <div className="choice-grid">
        <button className="choice" onClick={() => setStep('scratch')}>
          <div className="ci">
            <Wand2 size={20} />
          </div>
          <div className="ct">Create from scratch</div>
          <div className="cd">Pick any Minecraft version (releases, snapshots, old versions) and Fabric, Forge, NeoForge or vanilla. Vanta downloads everything it needs.</div>
        </button>
        <button className="choice" onClick={() => setStep('pack')}>
          <div className="ci">
            <Package size={20} />
          </div>
          <div className="ct">Import a Modrinth modpack</div>
          <div className="cd">Browse and install modpacks from Modrinth, or import a .mrpack file you already have. Each pack gets its own new instance.</div>
        </button>
        <button className="choice" disabled={instances.length === 0} onClick={() => setStep('upgrade')}>
          <div className="ci">
            <ArrowUpCircle size={20} />
          </div>
          <div className="ct">Update an instance</div>
          <div className="cd">Bring one of your instances to a newer Minecraft version, with its worlds, settings and mods. The old one stays unless you choose otherwise.</div>
        </button>
      </div>
    </Modal>
  )
}

/** Which instance to bring to a newer Minecraft version; the ones on the oldest version come first. */
function PickOld({ back, pick }: { back: React.ReactNode; pick: (i: Instance) => void }) {
  const { closeModal, instances } = useStore()
  const [newest, setNewest] = useState<string>()
  useEffect(() => {
    api.listMinecraftVersions().then((r) => setNewest(r.latest.release)).catch(() => undefined)
  }, [])
  const list = useMemo(() => [...instances].sort((a, b) => a.mcVersion.localeCompare(b.mcVersion, undefined, { numeric: true }) || a.name.localeCompare(b.name)), [instances])
  return (
    <Modal title="Update an instance" icon={back} onClose={closeModal} size="wide">
      <div className="muted" style={{ marginBottom: 14 }}>Pick the instance. Next, you choose the Minecraft version and see which mods come along.</div>
      <div className="old-list">
        {list.map((i) => (
          <button key={i.id} className="old-inst" onClick={() => pick(i)}>
            <InstanceIcon inst={i} size={44} />
            <span className="grow">
              <b className="ellipsis">{i.name}</b>
              <span className="muted ellipsis">
                {loaderLine(i)} · {ago(i.lastPlayed)}
              </span>
            </span>
            {i.mcVersion === newest && <span className="chip">Newest version</span>}
            <ChevronRight size={18} className="muted" />
          </button>
        ))}
      </div>
    </Modal>
  )
}

const LOADERS: { v: Loader; label: string; color: string }[] = [
  { v: 'vanilla', label: 'Vanilla', color: '#5fa63b' },
  { v: 'fabric', label: 'Fabric', color: '#dbb68c' },
  { v: 'forge', label: 'Forge', color: '#e0e0e8' },
  { v: 'neoforge', label: 'NeoForge', color: '#f39c3d' }
]

function Scratch({ back }: { back: React.ReactNode }) {
  const { closeModal, settings, info, notify, select } = useStore()
  const [loader, setLoader] = useState<Loader>('fabric')
  const [versions, setVersions] = useState<McVersion[]>([])
  const [supported, setSupported] = useState<string[] | null>(null)
  const [kinds, setKinds] = useState({ release: true, snapshot: !!settings?.showSnapshots, old: false })
  const [mc, setMc] = useState('')
  const [loaderVersions, setLoaderVersions] = useState<LoaderVersion[]>([])
  const [lv, setLv] = useState('')
  const [name, setName] = useState('')
  const [nameTouched, setNameTouched] = useState(false)
  const [icon, setIcon] = useState('builtin:grass')
  const [iconFile, setIconFile] = useState<string>()
  const [mem, setMem] = useState(settings?.defaultMemoryMb ?? 4096)
  const [javas, setJavas] = useState<JavaInstall[]>([])
  const [java, setJava] = useState('')
  const [gameDir, setGameDir] = useState('')
  const [vanta, setVanta] = useState(true)
  const [vantaOk, setVantaOk] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.listMinecraftVersions().then((r) => {
      setVersions(r.versions)
      setMc(r.latest.release)
    }).catch((e) => setErr(e.message))
    api.detectJava().then(setJavas).catch(() => undefined)
  }, [])

  useEffect(() => {
    let dead = false // another loader was picked before the answer came
    setSupported(null)
    api.loaderGameVersions(loader).then((v) => !dead && setSupported(v)).catch(() => !dead && setSupported([]))
    return () => {
      dead = true
    }
  }, [loader])

  const list = useMemo(
    () =>
      versions.filter((v) => {
        if (supported && !supported.includes(v.id)) return false
        if (v.type === 'release') return kinds.release
        if (v.type === 'snapshot') return kinds.snapshot
        return kinds.old
      }),
    [versions, supported, kinds]
  )

  useEffect(() => {
    if (list.length && !list.some((v) => v.id === mc)) setMc(list[0].id)
  }, [list, mc])

  useEffect(() => {
    setLoaderVersions([])
    setLv('')
    if (!mc || loader === 'vanilla') return
    let dead = false
    setErr('')
    api.listLoaderVersions(loader, mc).then((l) => {
      if (dead) return
      setLoaderVersions(l)
      setLv((l.find((x) => x.tag === 'recommended') ?? l.find((x) => x.stable) ?? l[0])?.version ?? '')
    }).catch((e) => !dead && setErr(e.message))
    return () => {
      dead = true
    }
  }, [loader, mc])

  useEffect(() => {
    if (!nameTouched) setName(`${loader === 'vanilla' ? 'Minecraft' : LOADERS.find((l) => l.v === loader)!.label} ${mc}`.trim())
  }, [loader, mc, nameTouched])

  useEffect(() => {
    if (!mc) return
    let dead = false
    api.vantaModSupport(loader, mc).then((ok) => !dead && setVantaOk(ok)).catch(() => !dead && setVantaOk(false))
    return () => {
      dead = true
    }
  }, [loader, mc])

  const totalMem = info?.totalMemoryMb ?? 16384
  const create = async () => {
    setBusy(true)
    setErr('')
    try {
      const inst = await api.createInstance({
        name,
        mcVersion: mc,
        loader,
        loaderVersion: loader === 'vanilla' ? undefined : lv || undefined,
        icon: iconFile ? undefined : icon,
        iconFile,
        javaPath: java || undefined,
        memoryMb: mem,
        gameDir: gameDir || undefined,
        vantaMod: vanta
      })
      select(inst.id)
      notify('info', `Installing ${inst.name}`, 'Progress shows in the title bar. You can keep using Vanta.')
      closeModal()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Create from scratch"
      icon={back}
      onClose={closeModal}
      size="wide"
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !mc || !name.trim() || (loader !== 'vanilla' && !lv)} onClick={create}>
            {busy ? <span className="spinner" /> : <Download size={15} />} Create and install
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 18 }}>
        {err && <Notice kind="bad">{err}</Notice>}
        <div className="field">
          <label>Mod loader</label>
          <div className="loader-pick">
            {LOADERS.map((l) => (
              <button key={l.v} className={cls(loader === l.v && 'on')} onClick={() => setLoader(l.v)}>
                <span className="dot" style={{ background: l.color, width: 9, height: 9 }} />
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Minecraft version</label>
            <select className="select" value={mc} onChange={(e) => setMc(e.target.value)}>
              {list.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id}
                  {v.type !== 'release' ? `  (${v.type.replace('old_', '')})` : ''}
                </option>
              ))}
            </select>
            <div className="row" style={{ gap: 14, marginTop: 2 }}>
              {(['release', 'snapshot', 'old'] as const).map((k) => (
                <label key={k} className={cls('check', kinds[k] && 'on')} onClick={() => setKinds((s) => ({ ...s, [k]: !s[k] }))}>
                  <span className="box">{kinds[k] && '✓'}</span>
                  {k === 'old' ? 'Beta & alpha' : `${k}s`}
                </label>
              ))}
            </div>
            {supported === null && loader !== 'vanilla' && <div className="hint">Loading versions {LOADERS.find((l) => l.v === loader)?.label} supports…</div>}
          </div>
          <div className="field">
            <label>{loader === 'vanilla' ? 'Loader version' : `${LOADERS.find((l) => l.v === loader)!.label} version`}</label>
            <select className="select" value={lv} disabled={loader === 'vanilla' || loaderVersions.length === 0} onChange={(e) => setLv(e.target.value)}>
              {loader === 'vanilla' && <option>Not needed</option>}
              {loader !== 'vanilla' && loaderVersions.length === 0 && <option>{mc ? 'Loading…' : 'Pick a version'}</option>}
              {loaderVersions.map((v) => (
                <option key={v.version} value={v.version}>
                  {v.version}
                  {v.tag ? `  (${v.tag})` : !v.stable ? '  (beta)' : ''}
                </option>
              ))}
            </select>
          </div>
          {vantaOk === false && mc && (
            <div className="field full">
              <Notice kind={info?.vantaModAvailable.some((b) => b.mcVersion === mc) ? 'info' : 'warn'}>{noClient(loader, mc, info?.vantaModAvailable)}</Notice>
            </div>
          )}
          <div className="field full">
            <label>Name</label>
            <input
              className="input"
              value={name}
              maxLength={64}
              onChange={(e) => {
                setName(e.target.value)
                setNameTouched(true)
              }}
            />
          </div>
          <div className="field full">
            <label>Icon</label>
            <div className="icon-pick">
              {Object.keys(BUILTIN_ICONS).map((k) => (
                <button key={k} className={cls(!iconFile && icon === `builtin:${k}` && 'on')} title={BUILTIN_ICONS[k].label} onClick={() => (setIcon(`builtin:${k}`), setIconFile(undefined))}>
                  <BlockIcon kind={k} size={32} />
                </button>
              ))}
              <button
                className={cls(iconFile && 'on')}
                title="Use your own image"
                style={{ width: 42, display: 'grid', placeItems: 'center' }}
                onClick={async () => {
                  const f = await api.pickFile('image')
                  if (f) setIconFile(f)
                }}
              >
                <Upload size={15} className="muted" />
              </button>
            </div>
            {iconFile && <div className="hint ellipsis">{iconFile}</div>}
          </div>
          <div className="field full">
            <div className="row">
              <label className="label grow">Memory (RAM)</label>
              <span className="mono" style={{ fontSize: 12.5 }}>
                {(mem / 1024).toFixed(1)} GB
              </span>
            </div>
            <Slider value={mem} min={1024} max={Math.max(4096, Math.min(32768, totalMem - 2048))} step={512} onChange={setMem} />
            <div className="hint">
              This PC has {(totalMem / 1024).toFixed(0)} GB. 4-6 GB suits most modpacks; giving more than needed can make garbage collection pauses longer.
            </div>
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
            </select>
          </div>
          <div className="field">
            <label>Game folder</label>
            <div className="row" style={{ gap: 6 }}>
              <input className="input" placeholder="Default (inside the instance)" value={gameDir} readOnly />
              <button className="btn icon" title="Choose folder" onClick={async () => setGameDir((await api.pickFolder()) ?? '')}>
                <FolderOpen size={15} />
              </button>
            </div>
          </div>
          <div className="field full">
            <div className="row">
              <div className="grow">
                <div className="label">Vanta in-game client</div>
                <div className="hint">
                  {vantaOk === false ? `Not in ${loader === 'vanilla' ? 'vanilla' : LOADERS.find((l) => l.v === loader)!.label} ${mc}.` : 'Adds the Vanta menu and Right Shift HUD editor to this instance.'}
                </div>
              </div>
              <Toggle on={vanta && !!vantaOk} disabled={!vantaOk} onChange={setVanta} />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function PackImport({ back }: { back: React.ReactNode }) {
  const { closeModal, notify, select } = useStore()
  const [tab, setTab] = useState<'browse' | 'file'>('browse')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<ModrinthSearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const reqId = useRef(0)
  const [file, setFile] = useState<string>()
  const [preview, setPreview] = useState<PackPreview>()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<string>()
  const [over, setOver] = useState(false)

  const load = useCallback(
    async (offset: number) => {
      const id = offset === 0 ? ++reqId.current : reqId.current
      setLoading(true)
      setErr('')
      try {
        const r = await api.search({ query: q, projectType: 'modpack', sort: q ? 'relevance' : 'downloads', offset, limit: 20 })
        if (id !== reqId.current) return
        setHits((h) => (offset === 0 ? r.hits : [...h, ...r.hits.filter((x) => !h.some((y) => y.project_id === x.project_id))]))
        setTotal(r.hits.length ? r.total_hits : 0)
        if (offset === 0) listRef.current?.scrollTo(0, 0)
      } catch (e) {
        if (id === reqId.current) setErr((e as Error).message)
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    },
    [q]
  )

  useEffect(() => {
    if (tab !== 'browse') return
    setLoading(true)
    reqId.current++ // answers to the last search don't count any more
    const t = setTimeout(() => void load(0), q ? 250 : 0)
    return () => clearTimeout(t)
  }, [load, q, tab])

  // the next packs load a bit before the end of the list is reached
  const more = hits.length > 0 && hits.length < total
  useEffect(() => {
    const el = endRef.current
    if (!el || !more || loading || err) return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void load(hits.length), { root: listRef.current, rootMargin: '700px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [more, loading, err, hits.length, load, tab])

  const choose = async (f: string) => {
    setErr('')
    setFile(f)
    setPreview(undefined)
    try {
      setPreview(await api.previewPack(f))
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const installOnline = async (h: ModrinthSearchHit) => {
    setBusy(h.project_id)
    notify('info', `Installing ${h.title}`, 'This can take a few minutes. Progress shows in the title bar.')
    closeModal()
    try {
      const inst = await api.installModrinthPack(h.project_id)
      select(inst.id)
      notify('success', `${h.title} is ready`)
    } catch (e) {
      notify('error', `${h.title} failed to install`, (e as Error).message)
    }
  }

  return (
    <Modal title="Import a Modrinth modpack" icon={back} onClose={closeModal} size="wide">
      <div className="tabs" style={{ marginTop: -4 }}>
        <button className={cls(tab === 'browse' && 'on')} onClick={() => setTab('browse')}>
          <Search size={14} /> Browse Modrinth
        </button>
        <button className={cls(tab === 'file' && 'on')} onClick={() => setTab('file')}>
          <FileArchive size={14} /> From a file
        </button>
      </div>
      {err && <Notice kind="bad">{err}</Notice>}
      {tab === 'browse' ? (
        <div className="pack-browse">
          <div className="search">
            <Search size={16} />
            <input className="input" autoFocus placeholder="Search modpacks…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="pack-list" ref={listRef}>
            {loading && hits.length === 0 && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 76 }} />)}
            {hits.map((h) => (
              <div key={h.project_id} className="mod-card" style={{ cursor: 'default' }}>
                {h.icon_url ? <img className="mod-icon" src={h.icon_url} alt="" /> : <div className="mod-icon"><Package size={22} /></div>}
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="mod-title">{h.title}</span>
                    <span className="faint" style={{ fontSize: 12 }}>by {h.author}</span>
                  </div>
                  <div className="mod-desc">{h.description}</div>
                  <div className="mod-stats">
                    <span>
                      <Download size={12} /> {compact(h.downloads)}
                    </span>
                    <span>{h.versions.length ? `MC ${h.versions[h.versions.length - 1]}` : ''}</span>
                    {h.display_categories?.filter((c) => ['fabric', 'forge', 'neoforge', 'quilt'].includes(c)).map((c) => (
                      <span key={c} className="chip">{c}</span>
                    ))}
                  </div>
                </div>
                <button className="btn primary sm" disabled={!!busy} style={{ alignSelf: 'center' }} onClick={() => installOnline(h)}>
                  <Download size={14} /> Install
                </button>
              </div>
            ))}
            {!loading && !err && hits.length === 0 && <Empty icon={<Search size={20} />} title="No modpacks found">Try another name.</Empty>}
            <div ref={endRef} style={{ height: 1 }} />
            {more && loading && <div className="row" style={{ justifyContent: 'center', padding: '10px 0 14px' }}><span className="spinner" /></div>}
            {more && err && !loading && <button className="btn sm" style={{ alignSelf: 'center' }} onClick={() => void load(hits.length)}>Try again</button>}
          </div>
        </div>
      ) : (
        <div className="col" style={{ gap: 14 }}>
          <div
            className={cls('dropzone', over && 'over')}
            onClick={async () => {
              const f = await api.pickFile('mrpack')
              if (f) void choose(f)
            }}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              const f = e.dataTransfer.files[0]
              if (f) void choose(window.vanta.pathForFile(f))
            }}
          >
            <Upload size={22} style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>Drop a .mrpack file here, or click to choose one</div>
            <div className="hint" style={{ marginTop: 4 }}>
              Modrinth modpack files and Modrinth App profile exports (.mrpack)
            </div>
          </div>
          {file && !preview && !err && <div className="skeleton" style={{ height: 80 }} />}
          {preview && (
            <div className="card">
              <div className="row">
                <Sparkles size={18} className="muted" />
                <div className="grow">
                  <div style={{ fontWeight: 650, fontSize: 15 }}>
                    {preview.name} <span className="muted">{preview.version}</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Minecraft {preview.mcVersion} · {preview.loader} {preview.loaderVersion ?? ''} · {preview.fileCount} files
                  </div>
                  {preview.summary && <div className="hint" style={{ marginTop: 4 }}>{preview.summary}</div>}
                </div>
                <button
                  className="btn primary"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy('file')
                    closeModal()
                    notify('info', `Importing ${preview.name}`)
                    try {
                      const inst = await api.importPack(file!)
                      select(inst.id)
                      notify('success', `${preview.name} is ready`)
                    } catch (e) {
                      notify('error', 'Import failed', (e as Error).message)
                    }
                  }}
                >
                  <Download size={15} /> Import
                </button>
              </div>
            </div>
          )}
          <Notice>Every file in a modpack is checked: paths can't leave the new instance folder, downloads must come from Modrinth-approved hosts and match their hashes. Existing instances are never overwritten.</Notice>
        </div>
      )}
    </Modal>
  )
}
