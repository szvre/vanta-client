import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Clipboard, Copy, ExternalLink, FolderOpen, Image as ImageIcon, RefreshCw, Search, Trash2, X } from 'lucide-react'
import type { Screenshot } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { useKept } from '../lib/kept'
import { bytes } from '../lib/format'
import { Confirm, Empty } from '../components/ui'

/** Small pictures already loaded, so they don't blink when the page opens again. */
const thumbs = new Map<string, string>()

/** Loads a thumbnail only when the card scrolls into view. */
function Thumb({ s, onClick }: { s: Screenshot; onClick: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState(() => thumbs.get(s.path))
  useEffect(() => {
    const el = ref.current
    if (!el || thumbs.has(s.path)) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          api
            .screenshotThumb(s.path)
            .then((d) => {
              if (thumbs.size > 300) thumbs.clear()
              thumbs.set(s.path, d)
              setSrc(d)
            })
            .catch(() => undefined)
        }
      },
      { rootMargin: '300px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [s.path])
  return (
    <div className="shot-card" ref={ref} onClick={onClick}>
      {src ? <img src={src} alt="" /> : <div className="skeleton" style={{ aspectRatio: '16/9', borderRadius: 0 }} />}
      <div className="cap">
        <span className="ellipsis">{s.instanceName}</span>
        <span>{new Date(s.time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
      </div>
    </div>
  )
}

export function Screenshots() {
  const { shotsTick, run, openModal, notify } = useStore()
  const [shots, setShots] = useKept<Screenshot[] | undefined>('screenshots', undefined)
  const [instance, setInstance] = useState('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<number>()

  const load = useCallback(() => {
    api.screenshots().then(setShots).catch((e) => notify('error', 'Could not read screenshots', e.message))
  }, [notify])
  useEffect(load, [load, shotsTick])

  const instances = useMemo(() => [...new Map((shots ?? []).map((s) => [s.instanceId, s.instanceName])).entries()], [shots])
  const list = useMemo(
    () =>
      (shots ?? []).filter((s) => (instance === 'all' || s.instanceId === instance) && (q === '' || `${s.fileName} ${s.instanceName}`.toLowerCase().includes(q.toLowerCase()))),
    [shots, instance, q]
  )

  // group by day
  const groups = useMemo(() => {
    const m = new Map<string, { s: Screenshot; i: number }[]>()
    list.forEach((s, i) => {
      const k = new Date(s.time).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      ;(m.get(k) ?? m.set(k, []).get(k)!).push({ s, i })
    })
    return [...m.entries()]
  }, [list])

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Screenshots</h1>
          <div className="sub">{shots ? `${shots.length} screenshots across your instances${instances.some(([id]) => id === 'bedrock') ? ' and Bedrock' : ''}` : 'Looking for screenshots…'}</div>
        </div>
        <button className="btn" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <div className="toolbar">
        <div className="search grow">
          <Search size={16} />
          <input className="input" placeholder="Search by file or instance…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" style={{ width: 220 }} value={instance} onChange={(e) => setInstance(e.target.value)}>
          <option value="all">All instances</option>
          {instances.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {shots && list.length === 0 && (
        <Empty icon={<ImageIcon size={20} />} title={shots.length ? 'No matches' : 'No screenshots yet'}>
          Press <span className="kbd">F2</span> in game. Screenshots from every Vanta instance (and Bedrock) appear here automatically.
        </Empty>
      )}
      {!shots && (
        <div className="shot-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '16/10' }} />
          ))}
        </div>
      )}
      {groups.map(([day, items]) => (
        <div key={day} style={{ marginBottom: 22 }}>
          <div className="section-label">{day}</div>
          <div className="shot-grid">
            {items.map(({ s, i }) => (
              <Thumb key={s.path} s={s} onClick={() => setOpen(i)} />
            ))}
          </div>
        </div>
      ))}
      {open !== undefined && list[open] && (
        <Viewer
          list={list}
          index={open}
          setIndex={setOpen}
          onClose={() => setOpen(undefined)}
          onDelete={(s) =>
            openModal(
              <Confirm
                title="Delete this screenshot?"
                body={`${s.fileName} moves to the Recycle Bin.`}
                confirmLabel="Delete"
                danger
                onConfirm={async () => {
                  await run(() => api.screenshotAction('delete', s.path))
                  setOpen(undefined)
                }}
              />
            )
          }
        />
      )}
    </div>
  )
}

function Viewer({ list, index, setIndex, onClose, onDelete }: { list: Screenshot[]; index: number; setIndex: (i: number) => void; onClose: () => void; onDelete: (s: Screenshot) => void }) {
  const { run } = useStore()
  const s = list[index]
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    setSrc(undefined)
    let dead = false
    api.screenshotFull(s.path).then((d) => !dead && setSrc(d)).catch(() => undefined)
    // preload the neighbours' thumbnails only (never all full images)
    return () => {
      dead = true
    }
  }, [s.path])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && index < list.length - 1) setIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [index, list.length, onClose, setIndex])
  return (
    <div className="viewer">
      <div className="viewer-img" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {src ? <img key={s.path} src={src} alt={s.fileName} /> : <span className="spinner" style={{ width: 28, height: 28 }} />}
        {index > 0 && (
          <button className="viewer-nav" style={{ left: 14 }} onClick={() => setIndex(index - 1)} aria-label="Previous">
            <ChevronLeft size={20} />
          </button>
        )}
        {index < list.length - 1 && (
          <button className="viewer-nav" style={{ right: 14 }} onClick={() => setIndex(index + 1)} aria-label="Next">
            <ChevronRight size={20} />
          </button>
        )}
      </div>
      <div className="viewer-bar">
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600 }} className="ellipsis">
            {s.fileName}
          </div>
          <div className="faint" style={{ fontSize: 12 }}>
            {s.instanceName} · {new Date(s.time).toLocaleString()} · {bytes(s.size)} · {index + 1} of {list.length}
          </div>
        </div>
        <button className="btn sm" onClick={() => run(() => api.screenshotAction('copyImage', s.path), 'Image copied')}>
          <Clipboard size={13} /> Copy image
        </button>
        <button className="btn sm" onClick={() => run(() => api.screenshotAction('copyFile', s.path), 'File copied')}>
          <Copy size={13} /> Copy file
        </button>
        <button className="btn sm" onClick={() => run(() => api.screenshotAction('open', s.path))}>
          <ExternalLink size={13} /> Open
        </button>
        <button className="btn sm" onClick={() => run(() => api.screenshotAction('reveal', s.path))}>
          <FolderOpen size={13} /> Show in folder
        </button>
        <button className="btn sm danger" onClick={() => onDelete(s)}>
          <Trash2 size={13} /> Delete
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={17} />
        </button>
      </div>
    </div>
  )
}
