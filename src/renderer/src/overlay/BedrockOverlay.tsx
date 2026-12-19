import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, Box, Calendar, Clock, Cpu, Gauge, Info, Keyboard, LayoutGrid, MemoryStick, MousePointerClick, Move, Palette, Search, Timer, TimerReset, Type, Wifi, X } from 'lucide-react'
import type { BedrockHudConfig, BedrockHudModule, BedrockHudStats, Settings } from '@shared/types'
import { api, on } from '../lib/api'
import { VantaMark } from '../components/ui'

/**
 * The Bedrock HUD, drawn in a see-through window that Vanta keeps over Bedrock's window.
 * Right Shift opens the menu (laid out like the Java client's): switch modules on, change their
 * look, and "Edit layout" to drag them anywhere.
 */
type ModId = 'fps' | 'cps' | 'keystrokes' | 'ping' | 'gpu' | 'cpu' | 'ram' | 'bedrockMem' | 'clock' | 'date' | 'session' | 'stopwatch' | 'text'
const MODULES: { id: ModId; name: string; desc: string; icon: typeof Cpu; x: number; y: number }[] = [
  { id: 'fps', name: 'FPS', desc: 'Frames per second (Intel PresentMon)', icon: Activity, x: 0.01, y: 0.38 },
  { id: 'cps', name: 'CPS', desc: 'Clicks per second, left | right', icon: MousePointerClick, x: 0.01, y: 0.02 },
  { id: 'keystrokes', name: 'Keystrokes', desc: 'W A S D, mouse buttons and jump', icon: Keyboard, x: 0.98, y: 0.96 },
  { id: 'ping', name: 'Ping', desc: 'Ping to a server you choose', icon: Wifi, x: 0.01, y: 0.08 },
  { id: 'gpu', name: 'GPU', desc: "Bedrock's graphics card use", icon: Gauge, x: 0.01, y: 0.14 },
  { id: 'cpu', name: 'CPU', desc: 'Processor use of your PC', icon: Cpu, x: 0.01, y: 0.2 },
  { id: 'ram', name: 'Memory', desc: 'Memory use of your PC', icon: MemoryStick, x: 0.01, y: 0.26 },
  { id: 'bedrockMem', name: 'Bedrock memory', desc: 'Memory Bedrock itself uses', icon: Box, x: 0.01, y: 0.32 },
  { id: 'clock', name: 'Clock', desc: 'The time', icon: Clock, x: 0.99, y: 0.02 },
  { id: 'date', name: 'Date', desc: "Today's date", icon: Calendar, x: 0.99, y: 0.08 },
  { id: 'session', name: 'Session time', desc: 'How long Bedrock has been open', icon: Timer, x: 0.99, y: 0.14 },
  { id: 'stopwatch', name: 'Stopwatch', desc: 'Starts when switched on', icon: TimerReset, x: 0.99, y: 0.2 },
  { id: 'text', name: 'Custom text', desc: 'Any text you like', icon: Type, x: 0.5, y: 0.02 }
]
const COLOURS = ['#ffffff', '#a5b4fc', '#7dd3fc', '#86efac', '#fde047', '#fdba74', '#fca5a5', '#f0abfc']
const DEFAULT: BedrockHudConfig = { enabled: true, modules: {}, background: true, scale: 1 }

function fmtTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function BedrockOverlay() {
  const [cfg, setCfg] = useState<BedrockHudConfig>(DEFAULT)
  const [stats, setStats] = useState<BedrockHudStats>()
  const [editing, setEditing] = useState(false)
  const [layout, setLayout] = useState(false)
  const [tab, setTab] = useState<'modules' | 'look'>('modules')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<ModId>()
  const [fpsErr, setFpsErr] = useState('')
  const [now, setNow] = useState(Date.now())
  const drag = useRef<{ id: ModId; dx: number; dy: number } | undefined>(undefined)
  const cfgRef = useRef(cfg)
  cfgRef.current = cfg

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode')
    void (api.getSettings() as Promise<Settings>).then((s) => {
      // the HUD window has no launcher store: take the accent colour from settings
      document.documentElement.style.setProperty('--accent', s.accent)
      setCfg({ ...DEFAULT, ...(s.bedrockHud ?? {}) })
    })
    return on<{ editing: boolean }>('bedrockHud', (e) => {
      setEditing(e.editing)
      if (!e.editing) setLayout(false)
    })
  }, [])

  // quick updates for keystrokes/CPS, otherwise once a second
  const fast = !!(cfg.modules.keystrokes?.on || cfg.modules.cps?.on)
  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const st = await api.bedrockHudStats()
        if (!alive) return
        setStats(st)
        setEditing(st.editing)
      } catch {
        /* the launcher is busy */
      }
      setNow(Date.now())
    }
    void tick()
    const t = setInterval(() => void tick(), fast ? 50 : 1000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [fast])

  // Esc closes the menu like Right Shift
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editing) {
        if (layout) setLayout(false)
        else void api.closeBedrockHudEditor()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [editing, layout])

  const save = useCallback((next: BedrockHudConfig) => {
    setCfg(next)
    void api.updateSettings({ bedrockHud: next })
  }, [])

  const mod = (id: ModId): BedrockHudModule => {
    const d = MODULES.find((m) => m.id === id)!
    return cfgRef.current.modules[id] ?? { on: false, x: d.x, y: d.y }
  }
  const setMod = (id: ModId, patch: Partial<BedrockHudModule>) => {
    const m = { ...mod(id), ...patch }
    if (id === 'stopwatch' && patch.on) m.since = Date.now()
    const c = cfgRef.current
    const next = { ...c, modules: { ...c.modules, [id]: m } }
    cfgRef.current = next
    save(next)
  }

  const value = (id: ModId): React.ReactNode => {
    const s = stats
    const m = mod(id)
    const label = m.label !== false
    const L = (name: string, v: string) => (label ? `${name} ${v}` : v)
    switch (id) {
      case 'fps': {
        const f = s?.fps
        if (f?.state === 'running') return L('FPS', f.fps !== undefined ? String(f.fps) : '…')
        if (f?.state === 'needs-permission' || f?.state === 'needs-signout') return 'FPS: see Right Shift menu'
        if (f?.state === 'failed') return 'FPS: unavailable'
        return L('FPS', '…')
      }
      case 'cps':
        return label ? `${s?.leftCps ?? 0} | ${s?.rightCps ?? 0} CPS` : `${s?.leftCps ?? 0} | ${s?.rightCps ?? 0}`
      case 'ping':
        return s?.pingAddress ? L('Ping', s.pingMs !== undefined ? `${s.pingMs} ms` : '…') : 'Ping: set a server'
      case 'gpu':
        return L('GPU', s?.gpuPercent !== undefined ? `${s.gpuPercent}%` : '…')
      case 'clock':
        return new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      case 'date':
        return new Date(now).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
      case 'session':
        return L('Session', s?.sessionStart ? fmtTime(now - s.sessionStart) : '0:00')
      case 'stopwatch':
        return L('Stopwatch', fmtTime(now - (m.since ?? now)))
      case 'cpu':
        return L('CPU', `${s?.cpuPercent ?? 0}%`)
      case 'ram':
        return L('RAM', `${((s?.memUsedMb ?? 0) / 1024).toFixed(1)} / ${((s?.memTotalMb ?? 0) / 1024).toFixed(0)} GB`)
      case 'bedrockMem':
        return L('Bedrock', s?.bedrockMemMb ? `${(s.bedrockMemMb / 1024).toFixed(2)} GB` : '…')
      case 'text':
        return m.text?.trim() || 'Custom text'
      case 'keystrokes': {
        const k = s?.keys ?? 0
        const key = (bit: number, text: string, wide = false) => <span className={`ks${k & (1 << bit) ? ' on' : ''}${wide ? ' wide' : ''}`}>{text}</span>
        return (
          <div className="ks-grid">
            <span />
            {key(0, 'W')}
            <span />
            {key(1, 'A')}
            {key(2, 'S')}
            {key(3, 'D')}
            <div className="ks-row">
              {key(5, 'LMB')}
              {key(6, 'RMB')}
            </div>
            <div className="ks-row">{key(4, '', true)}</div>
          </div>
        )
      }
    }
  }

  const onDown = (e: React.PointerEvent, id: ModId) => {
    if (!layout) return
    const el = e.currentTarget as HTMLElement
    const r = el.getBoundingClientRect()
    drag.current = { id, dx: e.clientX - r.left, dy: e.clientY - r.top }
    el.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const W = window.innerWidth - r.width
    const H = window.innerHeight - r.height
    const x = Math.max(0, Math.min(1, (e.clientX - d.dx) / Math.max(1, W)))
    const y = Math.max(0, Math.min(1, (e.clientY - d.dy) / Math.max(1, H)))
    setCfg((c) => ({ ...c, modules: { ...c.modules, [d.id]: { ...(c.modules[d.id] ?? { on: true, x, y }), x, y } } }))
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = undefined
    save(cfgRef.current)
  }

  // everything scales with the game window (designed at 1080p)
  const ui = Math.max(0.75, Math.min(2, window.innerHeight / 1080))
  const scale = (cfg.scale ?? 1) * ui
  const bgAlpha = cfg.bgOpacity ?? 0.55
  const shown = MODULES.filter((m) => mod(m.id).on)
  const list = MODULES.filter((m) => !query.trim() || `${m.name} ${m.desc}`.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div className={`bo-root${editing ? ' editing' : ''}${layout ? ' layout' : ''}`} style={{ ['--ui' as string]: ui }}>
      {shown.map((m) => {
        const p = mod(m.id)
        return (
          <div
            key={m.id}
            className={`bo-mod${cfg.background === false ? ' plain' : ''}`}
            style={{
              left: `calc(${p.x} * (100% - var(--w, 0px)))`,
              top: `calc(${p.y} * (100% - var(--h, 0px)))`,
              zoom: scale,
              color: p.color ?? cfg.color ?? '#fff',
              background: cfg.background === false ? 'none' : `rgba(10,10,14,${bgAlpha})`,
              borderRadius: (cfg.radius ?? 7) + 'px'
            }}
            ref={(el) => {
              if (el) {
                const r = el.getBoundingClientRect()
                el.style.setProperty('--w', `${r.width / scale}px`)
                el.style.setProperty('--h', `${r.height / scale}px`)
              }
            }}
            onPointerDown={(e) => onDown(e, m.id)}
            onPointerMove={onMove}
            onPointerUp={onUp}
          >
            {value(m.id)}
          </div>
        )
      })}

      {editing && layout && (
        <div className="bo-layoutbar">
          <Move size={16} /> Drag modules to move them
          <button className="bo-btn primary" onClick={() => setLayout(false)}>
            Done
          </button>
        </div>
      )}

      {editing && !layout && (
        <div className="bo-panel">
          <aside className="bo-side">
            <div className="bo-brand">
              <VantaMark size={26} />
              <b>VANTA</b>
              <span className="bo-brand-sub">BEDROCK</span>
            </div>
            <button className={`bo-nav${tab === 'modules' ? ' on' : ''}`} onClick={() => setTab('modules')}>
              <LayoutGrid size={17} /> HUD modules
            </button>
            <button className={`bo-nav${tab === 'look' ? ' on' : ''}`} onClick={() => setTab('look')}>
              <Palette size={17} /> Appearance
            </button>
            <div className="grow" />
            <button className="bo-btn primary wide" onClick={() => setLayout(true)}>
              <Move size={15} /> Edit layout
            </button>
          </aside>
          <section className="bo-main">
            <header className="bo-head">
              <h2>{tab === 'modules' ? 'HUD modules' : 'Appearance'}</h2>
              {tab === 'modules' && (
                <label className="bo-search">
                  <Search size={15} />
                  <input placeholder="Search modules" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
                </label>
              )}
              <button className="bo-x" title="Close (Right Shift)" onClick={() => void api.closeBedrockHudEditor()}>
                <X size={18} />
              </button>
            </header>

            {tab === 'modules' ? (
              <div className="bo-scroll">
                <div className="bo-grid">
                  {list.map((m) => {
                    const p = mod(m.id)
                    const Icon = m.icon
                    return (
                      <div key={m.id} className={`bo-card${p.on ? ' on' : ''}${open === m.id ? ' open' : ''}`}>
                        <div className="bo-card-top" onClick={() => setOpen(open === m.id ? undefined : m.id)}>
                          <span className="bo-ic">
                            <Icon size={18} />
                          </span>
                          <span className="grow">
                            <b>{m.name}</b>
                            <span className="bo-desc">{m.desc}</span>
                          </span>
                          <button
                            className={`bo-switch${p.on ? ' on' : ''}`}
                            aria-label={p.on ? `Turn ${m.name} off` : `Turn ${m.name} on`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setMod(m.id, { on: !p.on })
                            }}
                          >
                            <i />
                          </button>
                        </div>
                        {open === m.id && (
                          <div className="bo-card-set">
                            <div className="bo-row">
                              <span>Colour</span>
                              <div className="bo-swatches">
                                {COLOURS.map((c) => (
                                  <button key={c} className={`bo-sw${(p.color ?? cfg.color ?? '#ffffff') === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setMod(m.id, { color: c })} />
                                ))}
                              </div>
                            </div>
                            {m.id !== 'keystrokes' && m.id !== 'clock' && m.id !== 'date' && m.id !== 'text' && (
                              <div className="bo-row">
                                <span>Show the name</span>
                                <button className={`bo-switch${p.label !== false ? ' on' : ''}`} onClick={() => setMod(m.id, { label: p.label === false })}>
                                  <i />
                                </button>
                              </div>
                            )}
                            {m.id === 'ping' && (
                              <div className="bo-row">
                                <span>Server</span>
                                <input
                                  className="bo-input"
                                  placeholder="play.example.net"
                                  defaultValue={cfg.pingAddress ?? ''}
                                  onBlur={(e) => save({ ...cfgRef.current, pingAddress: e.target.value.trim().slice(0, 120) })}
                                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                                />
                              </div>
                            )}
                            {m.id === 'text' && (
                              <div className="bo-row">
                                <span>Text</span>
                                <input className="bo-input" maxLength={60} defaultValue={p.text ?? ''} onBlur={(e) => setMod('text', { text: e.target.value.slice(0, 60) })} />
                              </div>
                            )}
                            {m.id === 'stopwatch' && (
                              <div className="bo-row">
                                <span>Time</span>
                                <button className="bo-btn" onClick={() => setMod('stopwatch', { since: Date.now() })}>
                                  Reset
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {mod('fps').on && stats?.fps && ['needs-permission', 'needs-signout', 'failed', 'downloading'].includes(stats.fps.state) && (
                    <div className="bo-card info">
                      <div className="bo-card-top">
                        <span className="bo-ic">
                          <Info size={18} />
                        </span>
                        <span className="grow">
                          <b>FPS counter</b>
                          <span className="bo-desc">
                            {stats.fps.state === 'downloading'
                              ? "Downloading Intel's PresentMon (about 1 MB)…"
                              : stats.fps.state === 'needs-permission'
                                ? "Windows only lets programs count a game's frames with a one-time permission: your account joins Windows' built-in \"Performance Log Users\" group (one administrator prompt). It works after you next sign in to Windows."
                                : stats.fps.message}
                          </span>
                          {fpsErr && <span className="bo-desc" style={{ color: '#fca5a5' }}>{fpsErr}</span>}
                        </span>
                        {stats.fps.state === 'needs-permission' && (
                          <button
                            className="bo-btn primary"
                            onClick={() => {
                              setFpsErr('')
                              api.allowBedrockFps().catch((e: Error) => setFpsErr(e.message))
                            }}
                          >
                            Allow FPS counter
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bo-scroll bo-look">
                <div className="bo-row">
                  <span>HUD size</span>
                  <input type="range" min={0.6} max={2} step={0.05} value={cfg.scale ?? 1} onChange={(e) => setCfg({ ...cfg, scale: Number(e.target.value) })} onPointerUp={() => save(cfgRef.current)} />
                  <em>{Math.round((cfg.scale ?? 1) * 100)}%</em>
                </div>
                <div className="bo-row">
                  <span>Box behind text</span>
                  <button className={`bo-switch${cfg.background !== false ? ' on' : ''}`} onClick={() => save({ ...cfg, background: cfg.background === false })}>
                    <i />
                  </button>
                </div>
                <div className="bo-row">
                  <span>Box opacity</span>
                  <input type="range" min={0.1} max={1} step={0.05} value={bgAlpha} onChange={(e) => setCfg({ ...cfg, bgOpacity: Number(e.target.value) })} onPointerUp={() => save(cfgRef.current)} />
                  <em>{Math.round(bgAlpha * 100)}%</em>
                </div>
                <div className="bo-row">
                  <span>Corner roundness</span>
                  <input type="range" min={0} max={16} step={1} value={cfg.radius ?? 7} onChange={(e) => setCfg({ ...cfg, radius: Number(e.target.value) })} onPointerUp={() => save(cfgRef.current)} />
                  <em>{cfg.radius ?? 7}px</em>
                </div>
                <div className="bo-row">
                  <span>Text colour</span>
                  <div className="bo-swatches">
                    {COLOURS.map((c) => (
                      <button key={c} className={`bo-sw${(cfg.color ?? '#ffffff') === c ? ' on' : ''}`} style={{ background: c }} onClick={() => save({ ...cfg, color: c })} />
                    ))}
                  </div>
                </div>
                <p className="bo-note">The HUD shows in windowed and borderless fullscreen. Vanta draws it on top of the game window; nothing inside Bedrock is changed.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
