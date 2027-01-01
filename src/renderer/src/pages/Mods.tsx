import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, createElement } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { AlertTriangle, ArrowLeft, Box, Check, CheckCircle2, Download, ExternalLink, FileDown, FolderOpen, Gauge, Heart, Link2, Package, Palette, Plus, RefreshCw, Redo2, Search, Sparkles, Trash2, Undo2, X, ArrowUpCircle, Zap, Wrench, Compass, Flower2, Sword, Cog, PawPrint, Archive, Mountain, Grid2x2, Grid3x3, Camera, Minus, LayoutGrid, Type, Sun, Smile, type LucideIcon } from 'lucide-react'
import type {
  InstallPlan,
  InstalledMod,
  Instance,
  ModrinthProject,
  ModrinthSearchHit,
  ModrinthSort,
  ModrinthTeamMember,
  ModrinthVersion,
  ModUndo
} from '@shared/types'
import type { ContentType } from '@shared/api'
import { api } from '../lib/api'
import { FpsCheck } from '../components/FpsCheck'
import { useFileDrop } from '../lib/drop'
import { useStore, type ModsTab } from '../lib/store'
import { bareName, knownList, quickLook, rememberList, useInstalled } from '../lib/installed'
import { ago, bytes, cls, compact, loaderLine, since } from '../lib/format'
import { Confirm, Empty, Modal, Notice, Seg, Toggle } from '../components/ui'
import { InstanceIcon } from '../components/InstanceIcon'

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

function md(text: string): string {
  return DOMPurify.sanitize(marked.parse(text ?? '', { async: false }) as string, { FORBID_TAGS: ['style', 'iframe', 'form', 'input'], FORBID_ATTR: ['style'] })
}

const CAT_ICON: Record<string, LucideIcon> = {
  optimization: Zap,
  utility: Wrench,
  adventure: Compass,
  decoration: Flower2,
  equipment: Sword,
  'game-mechanics': Cog,
  mobs: PawPrint,
  storage: Archive,
  worldgen: Mountain,
  '16x': Grid2x2,
  '32x': Grid3x3,
  'vanilla-like': Box,
  realistic: Camera,
  simplistic: Minus,
  combat: Sword,
  gui: LayoutGrid,
  fonts: Type,
  'semi-realistic': Sun,
  fantasy: Sparkles,
  cartoon: Smile,
  potato: Gauge
}

const CATEGORIES: Record<ContentType, string[]> = {
  mod: ['optimization', 'utility', 'adventure', 'decoration', 'equipment', 'game-mechanics', 'mobs', 'storage', 'worldgen'],
  resourcepack: ['16x', '32x', 'vanilla-like', 'realistic', 'simplistic', 'combat', 'gui', 'fonts'],
  shader: ['vanilla-like', 'semi-realistic', 'realistic', 'fantasy', 'cartoon', 'potato']
}

export function Mods() {
  const { selected, instances, select, modsTab: tab, setModsTab: setTab } = useStore()
  const modded = instances
  const [type, setType] = useState<ContentType>('mod')
  const [projectId, setProjectId] = useState<string>()
  // each tab keeps its place in the list
  const pageRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef<Partial<Record<ModsTab, number>>>({})
  const opened = useRef<Partial<Record<ModsTab, boolean>>>({})
  opened.current[tab] = true
  useLayoutEffect(() => {
    if (pageRef.current && !projectId) pageRef.current.scrollTop = scrolled.current[tab] ?? 0
  }, [tab, projectId])
  const drop = useDropFiles(selected, (t) => {
    setProjectId(undefined)
    setType(t)
    setTab('installed')
  })

  if (!selected) {
    return (
      <div className="page">
        <Empty icon={<Box size={22} />} title="No instance selected">
          Create an instance in the right sidebar first. Mods are installed into the selected instance.
        </Empty>
      </div>
    )
  }

  return (
    <div className="drop-area" {...drop.on}>
    {drop.over && (
      <div className="drop-cover">
        <div>
          <FileDown size={34} />
          <b>Drop to add to {selected.name}</b>
          <span>Mods, resource packs and shader packs (.jar or .zip)</span>
        </div>
      </div>
    )}
    {projectId && <ProjectView inst={selected} projectId={projectId} type={type} onBack={() => setProjectId(undefined)} />}
    <div className="page" ref={pageRef} onScroll={(e) => (scrolled.current[tab] = e.currentTarget.scrollTop)} style={projectId ? { display: 'none' } : undefined}>
      <div className="mods-box">
      <div className="page-head">
        <div className="grow">
          <h1>Mods</h1>
          <div className="sub">Find, install and manage content.</div>
        </div>
        <div className="row mods-pick">
          <InstanceIcon inst={selected} size={34} />
          <select className="select mods-inst" value={selected.id} onChange={(e) => select(e.target.value)}>
            {modded.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {loaderLine(i)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {selected.loader === 'vanilla' && type === 'mod' && (
        <div style={{ marginBottom: 16 }}>
          <Notice kind="warn">
            {selected.name} is a vanilla instance, so it can't load mods. Resource packs and shaders still work. For mods, create a Fabric, Forge or NeoForge instance.
          </Notice>
        </div>
      )}
      <div className="mods-tabs">
        <div className="tabs">
          <button className={cls(tab === 'installed' && 'on')} onClick={() => setTab('installed')}>
            <Package size={14} /> Installed
          </button>
          <button className={cls(tab === 'browse' && 'on')} onClick={() => setTab('browse')}>
            <Search size={14} /> Browse
          </button>
        </div>
        <Seg
              value={type}
              onChange={setType}
              options={[
                { v: 'mod', label: <><Box size={13} /> Mods</> },
                { v: 'resourcepack', label: <><Palette size={13} /> Resource packs</> },
                { v: 'shader', label: <><Sparkles size={13} /> Shaders</> }
              ]}
            />
      </div>
      {/* both stay once opened: switching between them loads nothing again */}
      {opened.current.browse && (
        <div hidden={tab !== 'browse'}>
          <Browse inst={selected} type={type} open={setProjectId} />
        </div>
      )}
      {opened.current.installed && (
        <div hidden={tab !== 'installed'}>
          <Installed inst={selected} type={type} open={setProjectId} onAdd={() => setTab('browse')} />
        </div>
      )}
      </div>
    </div>
    </div>
  )
}

/** Files dragged from Windows onto the page go into the instance. */
function useDropFiles(inst: Instance | undefined, added: (t: ContentType) => void) {
  const { notify } = useStore()
  return useFileDrop(!!inst, async (paths) => {
    if (!inst) return
    try {
      const r = await api.addFiles(inst.id, paths)
      if (r.added.length) {
        const old = r.added.filter((a) => a.replaced).map((a) => a.name)
        notify('success', r.added.length === 1 ? `${r.added[0].name} added` : `${r.added.length} files added`, old.length ? `The version you had of ${old.join(', ')} is in the Recycle Bin.` : `In ${inst.name}`)
        added(r.added[0].type)
      }
      for (const f of r.failed.slice(0, 4)) notify('error', `${f.file} was not added`, f.why[0].toUpperCase() + f.why.slice(1) + '.')
      if (r.failed.length > 4) notify('error', `${r.failed.length - 4} more files were not added`)
    } catch (err) {
      notify('error', 'Could not add the files', (err as Error).message)
    }
  })
}

function loadersFor(inst: Instance, type: ContentType): string[] | undefined {
  if (type === 'mod') return inst.loader === 'vanilla' ? undefined : [inst.loader]
  if (type === 'shader') return undefined
  return undefined
}

/** First pages of searches already made; the start page of each kind also survives a restart. */
type Hits = { hits: ModrinthSearchHit[]; total: number }
const seenHits = new Map<string, Hits>()
const hitsKey = (key: string) => `vanta.mods.${key}`
function knownHits(key: string): Hits | undefined {
  const h = seenHits.get(key)
  if (h) return h
  try {
    const saved = localStorage.getItem(hitsKey(key))
    return saved ? (JSON.parse(saved) as Hits) : undefined
  } catch {
    return undefined
  }
}
function rememberHits(key: string, h: Hits, keep: boolean): void {
  if (seenHits.size > 40) seenHits.delete(seenHits.keys().next().value!)
  seenHits.set(key, h)
  if (!keep) return
  try {
    // one start page per kind and game version is plenty: the oldest ones go
    const old = Object.keys(localStorage).filter((k) => k.startsWith('vanta.mods.') && k !== hitsKey(key))
    for (const k of old.slice(0, Math.max(0, old.length - 11))) localStorage.removeItem(k)
    localStorage.setItem(hitsKey(key), JSON.stringify(h))
  } catch {
    /* only the head start is lost */
  }
}

const idsOf = (l?: InstalledMod[]): Set<string> | undefined => l && new Set(l.map((m) => m.projectId).filter((x): x is string => !!x))

function Browse({ inst, type, open }: { inst: Instance; type: ContentType; open: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<ModrinthSort>('relevance')
  const [cats, setCats] = useState<string[]>([])
  const [compatOnly, setCompatOnly] = useState(true)
  const [err, setErr] = useState('')
  const reqId = useRef(0)
  const sentinel = useRef<HTMLDivElement>(null)
  // what this instance already has, for the cards' Install buttons
  const { modsTick } = useStore()
  const mine = useInstalled(inst.id, type, modsTick)
  const have = useMemo(() => idsOf(mine.list), [mine.list])

  const base = useMemo(
    () => ({
      projectType: type,
      gameVersions: compatOnly ? [inst.mcVersion] : undefined,
      loaders: compatOnly ? loadersFor(inst, type) : undefined
    }),
    [type, compatOnly, inst.id, inst.mcVersion, inst.loader] // not the whole instance: it changes whenever anything is saved, and the list would jump to the top
  )

  // the start page: nothing typed, no filters -> the whole catalogue by downloads
  const landing = q.trim() === '' && cats.length === 0 && sort === 'relevance'
  const PAGE = 30

  // the first page as it was last time: shown at once, replaced when Modrinth has answered
  const key = JSON.stringify([base, q.trim(), sort, cats])
  const [hits, setHits] = useState<ModrinthSearchHit[]>(() => knownHits(key)?.hits ?? [])
  const [total, setTotal] = useState(() => knownHits(key)?.total ?? 0)
  const [loading, setLoading] = useState(true)
  const load = useCallback(
    async (offset: number) => {
      const id = offset === 0 ? ++reqId.current : reqId.current
      setLoading(true)
      setErr('')
      try {
        const effectiveSort = q.trim() === '' && sort === 'relevance' ? 'downloads' : sort
        const r = await api.search({ ...base, query: q.trim(), sort: effectiveSort, offset, limit: PAGE, categories: cats })
        if (offset === 0) rememberHits(key, { hits: r.hits, total: r.total_hits }, landing)
        if (id !== reqId.current) return // a newer search replaced this one
        setHits((h) => {
          if (offset === 0) return r.hits
          const seen = new Set(h.map((x) => x.project_id))
          return [...h, ...r.hits.filter((x) => !seen.has(x.project_id))]
        })
        setTotal(r.total_hits)
      } catch (e) {
        if (id === reqId.current) setErr((e as Error).message)
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    },
    [base, q, sort, cats, key, landing]
  )

  useLayoutEffect(() => {
    const known = knownHits(key)
    setHits(known?.hits ?? [])
    setTotal(known?.total ?? 0)
    setLoading(true)
    const t = setTimeout(() => void load(0), q ? 260 : 0)
    return () => clearTimeout(t)
  }, [load, q])


  // infinite scroll: load the next page when the end of the list comes into view
  const more = hits.length > 0 && hits.length < total
  useEffect(() => {
    const el = sentinel.current
    if (!el || !more || loading) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void load(hits.length)
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [more, loading, hits.length, load])

  return (
    <div>
      <div>
        <div className="toolbar fit">
          <div className="search grow">
            <Search size={16} />
            <input className="input" placeholder={`Search ${type === 'mod' ? 'mods' : type === 'shader' ? 'shaders' : 'resource packs'} on Modrinth…`} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className={cls('btn', compatOnly && 'on-toggle')} onClick={() => setCompatOnly((c) => !c)} title="Only show things that work with this instance">
            {compatOnly && <Check size={14} />} {compatOnly ? `Works with ${loaderLine(inst)}` : 'All versions'}
          </button>
          <select className="select" style={{ width: 170 }} value={sort} onChange={(e) => setSort(e.target.value as ModrinthSort)}>
            <option value="relevance">Relevance</option>
            <option value="downloads">Most downloaded</option>
            <option value="follows">Most followed</option>
            <option value="newest">Newest</option>
            <option value="updated">Recently updated</option>
          </select>
        </div>
        <div className="cat-chips">
          <button className={cls('cat-chip', cats.length === 0 && 'on')} onClick={() => setCats([])}>
            All
          </button>
          {CATEGORIES[type].map((c) => (
            <button key={c} className={cls('cat-chip', cats.includes(c) && 'on')} onClick={() => setCats((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))}>
              {CAT_ICON[c] && createElement(CAT_ICON[c], { size: 15 })}
              {c.replace(/-/g, ' ')}
            </button>
          ))}
        </div>
        {err && <Notice kind="bad">{err}</Notice>}
        <div className="row" style={{ marginBottom: 10, alignItems: 'baseline' }}>
          <div className="section-label grow" style={{ margin: 0 }}>
            {landing ? `Popular for ${loaderLine(inst)}` : q.trim() ? `Results for “${q.trim()}”` : 'Results'}
          </div>
          <div className="faint" style={{ fontSize: 12 }}>
            {loading && hits.length === 0 ? 'Searching…' : `${total.toLocaleString()} ${type === 'mod' ? 'mods' : type === 'shader' ? 'shaders' : 'packs'}`}
          </div>
        </div>
        {!loading && hits.length === 0 && !err ? (
          <Empty icon={<Search size={20} />} title="Nothing found">
            Try other words{compatOnly ? `, or turn off "Only ${loaderLine(inst)}"` : ''}.
          </Empty>
        ) : (
          <HitGrid hits={hits.length === 0 && loading ? undefined : hits} open={open} inst={inst} type={type} have={have} sure={mine.sure} />
        )}
        <div ref={sentinel} style={{ height: 1 }} />
        {more && (
          <div className="row" style={{ justifyContent: 'center', margin: '18px 0', gap: 10 }}>
            <span className="spinner" />
            <span className="faint">Loading more…</span>
          </div>
        )}
        {!more && hits.length > PAGE && (
          <div className="faint" style={{ textAlign: 'center', margin: '18px 0', fontSize: 12 }}>
            That's all {total.toLocaleString()}.
          </div>
        )}
      </div>
    </div>
  )
}

/** One-click install into the current instance; asks first only when something needs a decision. */
function QuickInstall({ inst, type, hit, installed }: { inst: Instance; type: ContentType; hit: ModrinthSearchHit; installed: boolean }) {
  const { notify, openModal } = useStore()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const vanillaMod = type === 'mod' && inst.loader === 'vanilla'
  if (installed || state === 'done') {
    return (
      <span className="quick-install done" title={`Installed in ${inst.name}`}>
        <Check size={14} /> Installed
      </span>
    )
  }
  return (
    <button
      className="quick-install"
      disabled={state === 'busy' || vanillaMod}
      title={vanillaMod ? 'Vanilla instances can\'t use mods.' : `Install into ${inst.name}`}
      onClick={async (e) => {
        e.stopPropagation()
        setState('busy')
        try {
          const plan = await api.planInstall(inst.id, hit.project_id, undefined, type)
          if (plan.problems.length || plan.conflicts.length || plan.items.length === 0) {
            // needs a look: show the full install dialog with the reason
            setState('idle')
            if (plan.items.length === 0 && !plan.problems.length && !plan.conflicts.length) {
              setState('done')
              return
            }
            openModal(<InstallDialog inst={inst} projectId={hit.project_id} type={type} title={hit.title} />)
            return
          }
          await api.executeInstall(inst.id, plan, type)
          setState('done')
          notify('success', `${hit.title} installed`, plan.items.length > 1 ? `Into ${inst.name}, with ${plan.items.length - 1} dependenc${plan.items.length > 2 ? 'ies' : 'y'}` : `Into ${inst.name}`)
        } catch (err) {
          setState('idle')
          notify('error', `Could not install ${hit.title}`, (err as Error).message)
        }
      }}
    >
      {state === 'busy' ? <span className="spinner" /> : <Download size={14} />}
      {state === 'busy' ? 'Installing' : 'Install'}
    </button>
  )
}

function HitGrid({ hits, open, inst, type, have, sure }: { hits?: ModrinthSearchHit[]; open: (id: string) => void; inst: Instance; type: ContentType; have?: Set<string>; sure: boolean }) {
  if (!hits) {
    return (
      <div className="card-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton" style={{ height: 104 }} />
        ))}
      </div>
    )
  }
  return (
    <div className="card-grid">
      {hits.map((h) => (
        <div key={h.project_id} className="mod-card" onClick={() => open(h.project_id)}>
          {h.icon_url ? <img className="mod-icon" src={h.icon_url} alt="" loading="lazy" /> : <div className="mod-icon"><Box size={22} /></div>}
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="mod-title ellipsis">{h.title}</div>
            <div className="faint ellipsis" style={{ fontSize: 12 }}>
              by {h.author}
            </div>
            <div className="mod-desc">{h.description}</div>
            <div className="mod-stats">
              <span>
                <Download size={12} /> {compact(h.downloads)}
              </span>
              <span>
                <Heart size={12} /> {compact(h.follows)}
              </span>
              <span className="ellipsis">{since(h.date_modified)}</span>
            </div>
          </div>
          {/* no button for the moment until it is known what is installed: it would turn into "Installed" */}
          {have && (sure || have.has(h.project_id)) ? <QuickInstall inst={inst} type={type} hit={h} installed={have.has(h.project_id)} /> : <span className="quick-install" style={{ visibility: 'hidden' }}><Check size={14} /> Installed</span>}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- project page

function ProjectView({ inst, projectId, type, onBack }: { inst: Instance; projectId: string; type: ContentType; onBack: () => void }) {
  const { openModal, modsTick } = useStore()
  const [p, setP] = useState<ModrinthProject>()
  const [members, setMembers] = useState<ModrinthTeamMember[]>([])
  const [versions, setVersions] = useState<ModrinthVersion[]>()
  const [allVersions, setAllVersions] = useState(false)
  const [deps, setDeps] = useState<ModrinthProject[]>([])
  const [tab, setTab] = useState<'about' | 'gallery' | 'versions'>('about')
  const [err, setErr] = useState('')
  const [zoom, setZoom] = useState<string>()

  const ctype: ContentType = p?.project_type === 'resourcepack' ? 'resourcepack' : p?.project_type === 'shader' ? 'shader' : type

  useEffect(() => {
    setErr('')
    Promise.all([api.project(projectId), api.projectMembers(projectId).catch(() => [])])
      .then(([proj, m]) => {
        setP(proj)
        setMembers(m)
      })
      .catch((e) => setErr(e.message))
  }, [projectId])

  useEffect(() => {
    setVersions(undefined)
    const loaders = ctype === 'mod' && inst.loader !== 'vanilla' && !allVersions ? [inst.loader] : undefined
    api
      .projectVersions(projectId, loaders, allVersions ? undefined : [inst.mcVersion])
      .then(setVersions)
      .catch((e) => setErr(e.message))
  }, [projectId, inst, allVersions, ctype])

  const { list: installed = [] } = useInstalled(inst.id, ctype, modsTick)

  const best = versions?.find((v) => v.game_versions.includes(inst.mcVersion) && (ctype !== 'mod' || v.loaders.includes(inst.loader)))
  useEffect(() => {
    const ids = (best?.dependencies ?? []).map((d) => d.project_id).filter((x): x is string => !!x)
    if (ids.length === 0) return setDeps([])
    api.dependencyProjects(ids).then(setDeps).catch(() => setDeps([]))
  }, [best])

  const mine = installed.find((m) => m.projectId === projectId)
  const owner = members.find((m) => m.role === 'Owner') ?? members[0]

  if (err && !p) return <div className="page"><Notice kind="bad">{err}</Notice></div>
  if (!p) {
    return (
      <div className="page">
        <div className="skeleton" style={{ height: 110, marginBottom: 16 }} />
        <div className="skeleton" style={{ height: 400 }} />
      </div>
    )
  }

  const install = (versionId?: string) => openModal(<InstallDialog inst={inst} projectId={projectId} versionId={versionId} type={ctype} title={p.title} replaceFile={mine?.fileName} />)

  return (
    <div className="page">
      <button className="btn ghost sm" onClick={onBack} style={{ marginBottom: 14 }}>
        <ArrowLeft size={14} /> Back
      </button>
      <div className="proj-box">
      <div className="proj-head">
        {p.icon_url ? <img className="mod-icon lg" src={p.icon_url} alt="" /> : <div className="mod-icon lg"><Box size={30} /></div>}
        <div className="proj-name">
          <h1>{p.title}</h1>
          {owner && <div className="faint">by {owner.user.username}</div>}
        </div>
        <div className="proj-about">
          <div className="muted">{p.description}</div>
          <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
            <span className="chip">
              <Download size={11} /> {compact(p.downloads)}
            </span>
            <span className="chip">
              <Heart size={11} /> {compact(p.followers)}
            </span>
            {p.categories.map((c) => (
              <span className="chip" key={c}>
                {c}
              </span>
            ))}
          </div>
        </div>
        <div className="proj-act">
          {mine ? (
            <>
              <span className="chip ok">
                <Check size={12} /> Installed {mine.version}
              </span>
              {best && best.id !== mine.versionId && (
                <button className="btn primary" onClick={() => install(best.id)}>
                  <ArrowUpCircle size={15} /> Update to {best.version_number}
                </button>
              )}
            </>
          ) : (
            <button className="btn primary lg" disabled={!best || (ctype === 'mod' && inst.loader === 'vanilla')} onClick={() => install()}>
              <Download size={16} /> Install
            </button>
          )}
          {!best && versions && <span className="chip warn">No version for {loaderLine(inst)}</span>}
          {best && !mine && (
            <span className="faint" style={{ fontSize: 12 }}>
              {best.version_number} for {loaderLine(inst)}
            </span>
          )}
        </div>
      </div>
      <div className="detail-layout">
        <div>
          <div className="tabs">
            <button className={cls(tab === 'about' && 'on')} onClick={() => setTab('about')}>
              Description
            </button>
            <button className={cls(tab === 'gallery' && 'on')} onClick={() => setTab('gallery')} disabled={!p.gallery.length}>
              Gallery {p.gallery.length ? `(${p.gallery.length})` : ''}
            </button>
            <button className={cls(tab === 'versions' && 'on')} onClick={() => setTab('versions')}>
              <span>Versions<span className="tab-more"> & changelog</span></span>
            </button>
          </div>
          {tab === 'about' && <div className="markdown" dangerouslySetInnerHTML={{ __html: md(p.body) }} />}
          {tab === 'gallery' && (
            <div className="gallery">
              {p.gallery.map((g) => (
                <img key={g.url} src={g.url} alt={g.title ?? ''} loading="lazy" onClick={() => setZoom(g.url)} />
              ))}
            </div>
          )}
          {tab === 'versions' && (
            <div className="col">
              <label className={cls('check', allVersions && 'on')} style={{ textTransform: 'none' }} onClick={() => setAllVersions((a) => !a)}>
                <span className="box">{allVersions && <Check size={11} strokeWidth={3} />}</span>
                Show versions for other Minecraft versions and loaders
              </label>
              {!versions && <div className="skeleton" style={{ height: 200 }} />}
              {versions?.length === 0 && <div className="muted">No versions match {loaderLine(inst)}.</div>}
              <div className="list">
                {versions?.slice(0, 60).map((v) => {
                  const ok = v.game_versions.includes(inst.mcVersion) && (ctype !== 'mod' || v.loaders.includes(inst.loader))
                  return (
                    <details key={v.id} className="list-item" style={{ display: 'block' }}>
                      <summary className="row" style={{ cursor: 'pointer', listStyle: 'none' }}>
                        <div className="grow">
                          <div style={{ fontWeight: 600 }}>
                            {v.version_number}{' '}
                            {v.version_type !== 'release' && <span className={cls('chip', v.version_type === 'alpha' ? 'bad' : 'warn')}>{v.version_type}</span>}
                          </div>
                          <div className="faint ellipsis" style={{ fontSize: 12 }}>
                            {v.loaders.join(', ')} · {v.game_versions.slice(-4).join(', ')}
                            {v.game_versions.length > 4 ? '…' : ''} · {since(v.date_published)}
                          </div>
                        </div>
                        {ok ? (
                          <button
                            className="btn sm"
                            onClick={(e) => {
                              e.preventDefault()
                              install(v.id)
                            }}
                          >
                            {mine?.versionId === v.id ? 'Reinstall' : 'Install'}
                          </button>
                        ) : (
                          <span className="chip">Not for this instance</span>
                        )}
                      </summary>
                      {v.changelog && <div className="markdown" style={{ marginTop: 10, fontSize: 12.5 }} dangerouslySetInnerHTML={{ __html: md(v.changelog) }} />}
                    </details>
                  )
                })}
              </div>
            </div>
          )}
        </div>
        <div className="col proj-side">
          <div className="card">
            <h3>Compatibility</h3>
            <div className="kv">
              <span className="k">Loaders</span>
              <span>{p.loaders.join(', ')}</span>
            </div>
            <div className="kv">
              <span className="k">Minecraft</span>
              <span className="ellipsis" style={{ maxWidth: 150 }} title={p.game_versions.join(', ')}>
                {p.game_versions.length > 3 ? `${p.game_versions[0]} – ${p.game_versions[p.game_versions.length - 1]}` : p.game_versions.join(', ')}
              </span>
            </div>
            <div className="kv">
              <span className="k">Client / server</span>
              <span>
                {p.client_side} / {p.server_side}
              </span>
            </div>
            <div className="kv">
              <span className="k">This instance</span>
              <span style={{ color: best ? 'var(--ok)' : 'var(--warn)' }}>{versions ? (best ? 'Compatible' : 'No matching version') : '…'}</span>
            </div>
            {best && (
              <div className="kv">
                <span className="k">Download</span>
                <span>{bytes(best.files.find((f) => f.primary)?.size ?? best.files[0]?.size ?? 0)}</span>
              </div>
            )}
          </div>
          {best && best.dependencies.length > 0 && (
            <div className="card">
              <h3>Dependencies</h3>
              {best.dependencies
                .filter((d) => d.dependency_type !== 'embedded')
                .map((d, i) => {
                  const dp = deps.find((x) => x.id === d.project_id)
                  return (
                    <div key={i} className="kv">
                      <span className="ellipsis">{dp?.title ?? d.file_name ?? d.project_id ?? 'Unknown'}</span>
                      <span className={cls('chip', d.dependency_type === 'required' ? 'accent' : d.dependency_type === 'incompatible' ? 'bad' : '')}>{d.dependency_type}</span>
                    </div>
                  )
                })}
              <div className="hint" style={{ marginTop: 8 }}>
                Required dependencies are installed with it.
              </div>
            </div>
          )}
          <div className="card col" style={{ gap: 6 }}>
            <h3>Links</h3>
            <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }} onClick={() => api.openExternal(`https://modrinth.com/${p.project_type}/${p.slug}`)}>
              <ExternalLink size={13} /> Modrinth page
            </button>
            {p.source_url && (
              <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }} onClick={() => api.openExternal(p.source_url!)}>
                <Link2 size={13} /> Source code
              </button>
            )}
            {p.issues_url && (
              <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }} onClick={() => api.openExternal(p.issues_url!)}>
                <AlertTriangle size={13} /> Issues
              </button>
            )}
            {p.license && <div className="hint">License: {p.license.name || p.license.id}</div>}
          </div>
        </div>
      </div>
      </div>
      {zoom && (
        <div className="viewer" onClick={() => setZoom(undefined)}>
          <div className="viewer-img">
            <img src={zoom} alt="" />
          </div>
        </div>
      )}
    </div>
  )
}

function InstallDialog({ inst: start, projectId, versionId, type, title, replaceFile }: { inst: Instance; projectId: string; versionId?: string; type: ContentType; title: string; replaceFile?: string }) {
  const { closeModal, notify, instances } = useStore()
  const [targetId, setTargetId] = useState(start.id)
  const inst = instances.find((i) => i.id === targetId) ?? start
  const [plan, setPlan] = useState<InstallPlan>()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setPlan(undefined)
    setErr('')
    // a version picked on the Versions tab only applies to the instance it was picked for
    const v = inst.id === start.id ? versionId : undefined
    api.planInstall(inst.id, projectId, v, type).then(setPlan).catch((e) => setErr(e.message))
  }, [inst.id, start.id, projectId, versionId, type])
  const total = plan?.items.reduce((s, i) => s + i.size, 0) ?? 0
  const blocked = !plan || plan.problems.length > 0 || plan.items.length === 0
  return (
    <Modal
      title={`Install ${title}`}
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={blocked || busy}
            onClick={async () => {
              setBusy(true)
              try {
                await api.executeInstall(inst.id, plan!, type, replaceFile)
                notify('success', `${title} installed`, plan!.items.length > 1 ? `With ${plan!.items.length - 1} dependenc${plan!.items.length > 2 ? 'ies' : 'y'}` : undefined)
                closeModal()
              } catch (e) {
                setErr((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <span className="spinner" /> : <Download size={15} />}
            {plan?.conflicts.length ? 'Install anyway' : 'Install'}
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        {replaceFile ? (
          <div className="muted" style={{ fontSize: 12.5 }}>
            Into <b style={{ color: 'var(--text)' }}>{inst.name}</b> ({loaderLine(inst)})
          </div>
        ) : (
          <div className="col" style={{ gap: 6 }}>
            <div className="section-label" style={{ margin: 0 }}>Install into</div>
            <div className="row" style={{ gap: 10 }}>
              <InstanceIcon inst={inst} size={30} />
              <select className="select grow" value={targetId} onChange={(e) => setTargetId(e.target.value)} disabled={busy}>
                {instances.map((i) => (
                  <option key={i.id} value={i.id} disabled={type === 'mod' && i.loader === 'vanilla'}>
                    {i.name} · {loaderLine(i)}
                    {type === 'mod' && i.loader === 'vanilla' ? ' (vanilla: no mods)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {err && <Notice kind="bad">{err}</Notice>}
        {!plan && !err && (
          <div className="row">
            <span className="spinner" /> <span className="muted">Checking versions and dependencies…</span>
          </div>
        )}
        {plan?.problems.map((p, i) => (
          <Notice key={i} kind="bad">
            {p}
          </Notice>
        ))}
        {plan?.conflicts.map((c, i) => (
          <Notice key={i} kind="warn">
            {c}
          </Notice>
        ))}
        {plan && plan.items.length > 0 && (
          <div className="list">
            {plan.items.map((i) => (
              <div key={i.projectId} className="list-item">
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{i.title}</div>
                  <div className="faint" style={{ fontSize: 12 }}>
                    {i.versionNumber} · {i.fileName}
                  </div>
                </div>
                <span className={cls('chip', i.reason === 'dependency' && 'accent')}>{i.reason === 'dependency' ? 'required dependency' : bytes(i.size)}</span>
              </div>
            ))}
          </div>
        )}
        {plan && plan.alreadyInstalled.length > 0 && <div className="hint">Already installed: {plan.alreadyInstalled.join(', ')}</div>}
        {plan && plan.items.length > 0 && <div className="hint">Total download {bytes(total)}. Every file is checked against Modrinth's SHA-512 hash.</div>}
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- update

const day = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

/** What is new in a mod, and which version to change to. */
function UpdateDialog({ inst, m, type, install }: { inst: Instance; m: InstalledMod; type: ContentType; install: (versionId: string) => Promise<void> }) {
  const { closeModal, notify } = useStore()
  const [list, setList] = useState<ModrinthVersion[]>()
  const [err, setErr] = useState('')
  const [pick, setPick] = useState(m.updateAvailable!.versionId)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api
      .projectVersions(m.projectId!, loadersFor(inst, type), [inst.mcVersion])
      .then(async (l) => {
        // the version you have may be made for another Minecraft version: show it all the same
        if (m.versionId && !l.some((v) => v.id === m.versionId)) {
          const all = await api.projectVersions(m.projectId!).catch(() => [])
          l = [...l, ...all.filter((v) => v.id === m.versionId)]
        }
        setList([...l].sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published)))
      })
      .catch((e) => setErr(e.message))
  }, [inst, m, type])
  const v = list?.find((x) => x.id === pick)
  return (
    <Modal
      title={`Update ${m.name}`}
      icon={m.iconUrl ? <img className="mod-icon sm" src={m.iconUrl} alt="" /> : undefined}
      size="wide"
      onClose={closeModal}
      footer={
        <>
          <span className="update-warn grow">
            <AlertTriangle size={15} /> An update can change how a mod works. Read what is new first.
          </span>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!v || busy || pick === m.versionId}
            onClick={async () => {
              setBusy(true)
              setErr('')
              try {
                await install(pick)
                notify('success', `${m.name} updated`, v!.version_number)
                closeModal()
              } catch (e) {
                setErr((e as Error).message)
                setBusy(false)
              }
            }}
          >
            {busy ? <span className="spinner" /> : <Download size={15} />}
            {pick === m.versionId ? 'Installed' : 'Update'}
          </button>
        </>
      }
    >
      {err && <Notice kind="bad">{err}</Notice>}
      {!list && !err && <div className="skeleton" style={{ height: 260 }} />}
      {list && (
        <div className="update-box">
          <div className="update-list" role="radiogroup" aria-label="Versions">
            {list.map((x) => (
              <button key={x.id} role="radio" aria-checked={x.id === pick} className={cls(x.id === pick && 'on')} title={x.version_number} onClick={() => setPick(x.id)}>
                <span className="ellipsis">{x.version_number}</span>
                {x.id === m.versionId && <span className="chip">Current</span>}
              </button>
            ))}
          </div>
          <div className="update-info">
            {v && (
              <>
                <div className="update-head">
                  <b>{v.version_number}</b>
                  <span className={cls('chip', v.version_type === 'release' ? 'ok' : 'warn')}>{v.version_type === 'release' ? 'Release' : v.version_type === 'beta' ? 'Beta' : 'Alpha'}</span>
                  <span className="faint">{day(v.date_published)}</span>
                </div>
                {v.changelog ? (
                  <div className="markdown" dangerouslySetInnerHTML={{ __html: md(v.changelog) }} />
                ) : (
                  <div className="muted">The author wrote nothing about what changed.</div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------- installed

/** The last lists shown, so coming back to the page shows them at once while they are read again. */
const lastUndo = new Map<string, ModUndo | null>()

/** Pack makers put colour codes (§b, §l) in file names: Minecraft shows colours, here they are only noise. */
const plain = (s: string): string => s.replace(/§./g, '')

function Installed({ inst, type, open, onAdd }: { inst: Instance; type: ContentType; open: (id: string) => void; onAdd: () => void }) {
  const { modsTick, run, notify } = useStore()
  const [list, setList] = useState<InstalledMod[] | undefined>(() => knownList(inst.id, type))
  const [checking, setChecking] = useState(false)
  const [filter, setFilter] = useState('')
  const [updating, setUpdating] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [back, setBack] = useState<ModUndo | null>(() => lastUndo.get(`${inst.id} ${type}`) ?? null)
  const [seen, setSeen] = useState(0)
  const hideKey = `vanta.undo.${inst.id}.${type}`
  const [hidden, setHiddenAt] = useState(() => Number(localStorage.getItem(hideKey) ?? 0))
  useLayoutEffect(() => setHiddenAt(Number(localStorage.getItem(hideKey) ?? 0)), [hideKey])
  const setHidden = (t: number): void => {
    localStorage.setItem(hideKey, String(t))
    setHiddenAt(t)
  }
  useEffect(() => {
    let dead = false
    const k = `${inst.id} ${type}`
    setBack(lastUndo.get(k) ?? null)
    api
      .modUndo(inst.id, type)
      .then((u) => {
        lastUndo.set(k, u)
        if (!dead) setBack(u)
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [inst.id, type, modsTick, seen])

  const reqId = useRef(0)
  // switches still on their way to the disk: a list read in the meantime would show them the old way
  const moving = useRef({ n: 0 })
  const load = useCallback(
    async (updates: boolean) => {
      if (moving.current.n && !updates) return // the last switch looks again
      const id = ++reqId.current // only the newest answer counts (another instance may be picked meanwhile)
      if (updates) setChecking(true)
      try {
        const l = await api.listContent(inst.id, type, updates)
        if (id !== reqId.current || moving.current.n) return
        rememberList(inst.id, type, l)
        setList(l)
      } catch (e) {
        if (id !== reqId.current) return
        notify('error', 'Could not read installed content', (e as Error).message)
        setList([])
      } finally {
        if (id === reqId.current) setChecking(false)
      }
    },
    [inst.id, type, notify]
  )
  /** The folder first (milliseconds), then what Modrinth says. */
  const look = useCallback(async () => {
    if (moving.current.n) return
    const id = ++reqId.current
    const l = await quickLook(inst.id, type).catch(() => undefined)
    if (id !== reqId.current || moving.current.n) return
    if (l) {
      rememberList(inst.id, type, l)
      setList(l)
    }
    void load(false)
  }, [load, inst.id, type])
  useLayoutEffect(() => {
    moving.current = { n: 0 }
    setChecking(false)
    setList(knownList(inst.id, type))
  }, [inst.id, type])
  useEffect(() => void look(), [look, modsTick])
  // packs and shaders can also be switched in the game: look again on the way back from it
  useEffect(() => {
    if (type === 'mod') return
    const again = (): void => void load(false)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [load, type])

  const update = async (m: InstalledMod, versionId = m.updateAvailable!.versionId): Promise<void> => {
    const plan = await api.planInstall(inst.id, m.projectId!, versionId, type)
    await api.executeInstall(inst.id, plan, type, m.fileName)
  }
  /** Switches move at once and can be clicked again right away; the disk follows. */
  const setOn = useCallback(
    (m: InstalledMod, v: boolean) => {
      const base = bareName(m.fileName)
      const w = moving.current
      const show = (change: (l: InstalledMod[]) => InstalledMod[]): void => {
        const l = knownList(inst.id, type)
        if (!l) return
        const next = change(l)
        rememberList(inst.id, type, next)
        if (w === moving.current) setList(next)
      }
      w.n++
      reqId.current++ // a list that is being read right now is out of date
      setChecking(false)
      show((l) => l.map((x) => (x.fileName === m.fileName ? { ...x, enabled: v, fileName: type === 'mod' ? (v ? base : `${base}.disabled`) : x.fileName } : v && type === 'shader' ? { ...x, enabled: false } : x)))
      api
        .setContentEnabled(inst.id, m.fileName, v, type)
        .catch((e) => {
          notify('error', `Could not switch ${plain(m.name)}`, (e as Error).message)
        })
        .finally(() => {
          w.n--
          if (!w.n && w === moving.current) void look()
        })
    },
    [inst.id, type, notify, look]
  )
  // who needs whom, worked out once per list
  const links = useMemo(() => {
    const names = new Map<string, string>()
    const needed = new Map<string, string[]>()
    for (const m of list ?? []) if (m.projectId && !names.has(m.projectId)) names.set(m.projectId, m.name)
    for (const m of list ?? []) for (const d of m.dependsOn ?? []) needed.set(d, [...(needed.get(d) ?? []), m.name])
    return { names, needed }
  }, [list])
  const updates = (list ?? []).filter((m) => m.updateAvailable)
  const shown = (list ?? []).filter((m) => plain(m.name).toLowerCase().includes(filter.toLowerCase()))

  return (
    <div>
      <div className="toolbar">
        <div className="search grow">
          <Search size={16} />
          <input className="input" placeholder="Filter installed…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <button className="btn primary" onClick={onAdd}>
          <Plus size={15} /> Add {type === 'mod' ? 'mods' : type === 'shader' ? 'shaders' : 'resource packs'}
        </button>
        <button className="btn check-btn" title="Check for updates" aria-label="Check for updates" disabled={checking} onClick={() => load(true)}>
          {checking ? <span className="spinner" /> : <RefreshCw size={15} />} <span className="wide-only">Check for updates</span>
        </button>
        {updates.length > 0 && (
          <button
            className="btn primary"
            disabled={updating}
            onClick={async () => {
              setUpdating(true)
              const r = await run(() => api.updateAllContent(inst.id, type))
              setUpdating(false)
              if (!r) return
              const n = r.updated.length
              const more = [
                r.kept.length ? `${r.kept.join(', ')} stay${r.kept.length === 1 ? 's' : ''} as they are: the new versions don't work with your other mods.`.replace(/s as they are: the new versions don't/, r.kept.length === 1 ? "s as it is: the new version doesn't" : "s as they are: the new versions don't") : '',
                r.also.length ? `Changed too, so everything fits: ${r.also.join(', ')}.` : '',
                r.failed.length ? `Could not be updated: ${r.failed.join(', ')}.` : ''
              ].filter(Boolean)
              notify(n ? 'success' : 'info', n ? `${n} ${n === 1 ? 'item' : 'items'} updated` : 'Nothing was updated', more.join(' ') || undefined)
              setSeen(Date.now())
              void load(false)
            }}
          >
            {updating ? <span className="spinner" /> : <ArrowUpCircle size={15} />} {updating ? 'Updating…' : `Update all (${updates.length})`}
          </button>
        )}
        <button className="btn check-btn" title="Open folder" aria-label="Open folder" onClick={() => run(() => api.openFolder(type === 'mod' ? 'mods' : 'gamedir', inst.id))}>
          <FolderOpen size={17} /> <span className="wide-only">Open folder</span>
        </button>
      </div>
      {back && !updating && back.time > hidden && (
        <div className="undo-bar">
          {back.next === 'undo' ? <CheckCircle2 size={18} className="ok" /> : <Undo2 size={18} />}
          <span className="grow">
            {back.next === 'undo' ? (back.what === 'update' ? `${back.count} ${back.count === 1 ? 'update' : 'updates'} installed` : 'Your mods were fixed') : back.what === 'update' ? 'The updates were taken back' : 'The fix was taken back'} <span className="faint">{ago(back.time).toLowerCase()}</span>
          </span>
          <button
            className="btn sm"
            disabled={undoing}
            onClick={async () => {
              setUndoing(true)
              const was = back.next
              const ok = await run(async () => (await api.undoMods(inst.id, type), true))
              setUndoing(false)
              if (ok) notify('success', was === 'undo' ? 'Your mods are back the way they were' : 'Done again')
            }}
          >
            {undoing ? <span className="spinner" /> : back.next === 'undo' ? <Undo2 size={14} /> : <Redo2 size={14} />} {back.next === 'undo' ? 'Undo' : 'Redo'}
          </button>
          <button className="icon-btn" title="Hide" aria-label="Hide" onClick={() => setHidden(back.time)}>
            <X size={15} />
          </button>
        </div>
      )}
      {type === 'mod' && list && <FpsCheck inst={inst} list={list} setOn={setOn} />}
      {!list && <div className="skeleton" style={{ height: 240 }} />}
      {list && list.length === 0 && (
        <Empty icon={<Package size={20} />} title={`No ${type === 'mod' ? 'mods' : type === 'shader' ? 'shaders' : 'resource packs'} installed`}>
          Use Browse to find some on Modrinth, or drag files from your PC onto this page.
        </Empty>
      )}
      {list && list.length > 0 && (
        <div className="list">
          {shown.map((m, i) => (
            <ModRow
              key={shown[i - 1] && bareName(shown[i - 1].fileName) === bareName(m.fileName) ? `${m.fileName} 2` : bareName(m.fileName)}
              inst={inst}
              type={type}
              m={m}
              needs={m.dependsOn?.map((d) => links.names.get(d) ?? 'a mod that is not installed').join(', ')}
              needed={(m.projectId && links.needed.get(m.projectId)?.join('\n')) || ''}
              open={open}
              setOn={setOn}
              update={update}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface RowProps {
  inst: Instance
  type: ContentType
  m: InstalledMod
  needs?: string
  /** names of the mods that need this one, one per line */
  needed: string
  open: (id: string) => void
  setOn: (m: InstalledMod, v: boolean) => void
  update: (m: InstalledMod, versionId?: string) => Promise<void>
}

function ModRow({ inst, type, m, needs, needed: by, open, setOn, update }: RowProps) {
  const { openModal, run, notify } = useStore()
  const needed = by ? by.split('\n') : []
  return (
    <div className={cls('list-item', !m.enabled && 'disabled')}>
      {m.iconUrl ? <img className="mod-icon sm" src={m.iconUrl} alt="" loading="lazy" /> : <div className="mod-icon sm"><Box size={16} /></div>}
      <div className="grow" style={{ minWidth: 0, cursor: m.projectId ? 'pointer' : 'default' }} onClick={() => m.projectId && open(m.projectId)}>
        <div style={{ fontWeight: 600 }} className="ellipsis">
          {plain(m.name)}
        </div>
        <div className="faint ellipsis" style={{ fontSize: 12 }}>
          {m.version ?? plain(m.fileName)}
          {needs ? ` · needs ${needs}` : ''}
          {needed.length ? ` · required by ${needed.join(', ')}` : ''}
          {!m.projectId ? ' · not from Modrinth' : ''}
        </div>
      </div>
      {m.updateAvailable && (
        <button
          className="icon-btn update"
          title={`Update to ${m.updateAvailable.versionNumber}`}
          aria-label={`Update ${m.name}`}
          onClick={() => openModal(<UpdateDialog inst={inst} m={m} type={type} install={(v) => update(m, v)} />)}
        >
          <Download size={16} />
        </button>
      )}
      <Toggle
        on={m.enabled}
        onChange={(v) => {
          setOn(m, v)
          if (!v && needed.length) notify('info', `${needed.join(', ')} need${needed.length === 1 ? 's' : ''} ${m.name}`, 'They may not load while it is disabled.')
        }}
      />
      <button
        className="icon-btn"
        title="Remove"
        onClick={() =>
          openModal(
            <Confirm
              title={`Remove ${m.name}?`}
              body={
                needed.length ? (
                  <>
                    <b style={{ color: 'var(--warn)' }}>{needed.join(', ')}</b> require{needed.length === 1 ? 's' : ''} it and will fail to load without it.
                  </>
                ) : (
                  `${m.fileName} will be deleted from the instance.`
                )
              }
              confirmLabel="Remove"
              danger
              onConfirm={() => run(() => api.removeContent(inst.id, m.fileName, type))}
            />
          )
        }
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}
