import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Users, Box, Camera, FileText, Folder, Gamepad2, Pencil, Play, Plus, Square, Terminal, Wifi, Wrench, X } from 'lucide-react'
import type { BedrockStatus, Screenshot, WifiModeStatus } from '@shared/types'
import { api } from '../lib/api'
import { useStore, isActive } from '../lib/store'
import { ago, cls, duration, loaderLine } from '../lib/format'
import { Empty, Progress, VantaMark } from '../components/ui'
import { greeting } from '../lib/i18n'
import { CreateInstance } from '../dialogs/CreateInstance'
import { HomeCard } from '../dialogs/HomeCard'
import { SignIn } from '../dialogs/SignIn'
import { Servers } from '../components/Servers'

export function Home() {
  const { social, settings, selected, sessions, tasks, run, openModal, accounts, go, consoleOf, consoleVersion, shotsTick, wifiTick } = useStore()
  const [heroImg, setHeroImg] = useState<string>()
  useEffect(() => {
    const load = (): void => void api.getHeroImage().then(setHeroImg).catch(() => setHeroImg(undefined))
    load()
    window.addEventListener('vanta-hero-image', load)
    return () => window.removeEventListener('vanta-hero-image', load)
  }, [settings?.heroStyle])
  const heroStyle = settings?.heroStyle === 'image' && !heroImg ? 'glow' : (settings?.heroStyle ?? 'glow')
  const [showConsole, setShowConsole] = useState(false)
  const [shots, setShots] = useState<Screenshot[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [wifi, setWifi] = useState<WifiModeStatus>()
  const consoleRef = useRef<HTMLDivElement>(null)

  const session = selected ? sessions[selected.id] : undefined
  const live = isActive(session)
  const task = Object.values(tasks).find((t) => t.instanceId === selected?.id && t.status === 'running')
  const account = accounts.accounts.find((a) => a.id === accounts.activeId)
  // "Welcome" the very first time, then a greeting for the time of day
  const [firstVisit] = useState(() => {
    const first = !localStorage.getItem('vanta.greeted')
    localStorage.setItem('vanta.greeted', '1')
    return first
  })
  const hello = greeting(account?.name, firstVisit)

  useEffect(() => {
    api.wifiStatus().then(setWifi).catch(() => undefined)
  }, [wifiTick])

  const [bedrock, setBedrock] = useState<BedrockStatus>()
  const [bedrockRunning, setBedrockRunning] = useState(false)
  useEffect(() => {
    let dead = false
    api.bedrockStatus().then((b) => !dead && (setBedrock(b), setBedrockRunning(!!b.running))).catch(() => undefined)
    const t = setInterval(() => document.visibilityState === 'visible' && api.bedrockRunning().then((r) => !dead && setBedrockRunning(r.running)).catch(() => undefined), 5000)
    return () => {
      dead = true
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!selected) return
    let dead = false
    api.screenshots().then(async (all) => {
      const mine = all.filter((s) => s.instanceId === selected.id).slice(0, 4)
      if (dead) return
      setShots(mine)
      const t: Record<string, string> = {}
      for (const s of mine) {
        try {
          t[s.path] = await api.screenshotThumb(s.path)
        } catch {
          /* thumbnails load lazily on the Screenshots page */
        }
      }
      if (!dead) setThumbs(t)
    }).catch(() => undefined)
    return () => {
      dead = true
    }
  }, [selected, shotsTick])

  const lines = useMemo(() => (selected ? consoleOf(selected.id).slice(-400) : []), [selected, consoleOf, consoleVersion])
  useEffect(() => {
    const el = consoleRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines, showConsole])

  if (!selected) {
    return (
      <div className="page">
        <Empty
          icon={<VantaMark size={26} />}
          title="Welcome to Vanta Client"
          action={
            <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              <button className="btn primary" onClick={() => openModal(<CreateInstance />)}>
                <Plus size={15} /> Create your first instance
              </button>
              {!account && (
                <button className="btn" onClick={() => openModal(<SignIn />)}>
                  Sign in with Microsoft
                </button>
              )}
            </div>
          }
        >
          Create an instance for any Minecraft version with Fabric, Forge, NeoForge or vanilla, or import a Modrinth modpack. Your instances live in the right sidebar.
        </Empty>
      </div>
    )
  }

  const launching = session?.status === 'preparing' || session?.status === 'launching'
  const crashed = session?.status === 'crashed'

  return (
    <div className="page">
      <div
        className={`hero hero-big hero-${heroStyle}`}
        style={heroStyle === 'image' ? ({ ['--hero-img' as string]: `url(${heroImg})` } as React.CSSProperties) : undefined}
      >
        <div className="grid-bg" />
        <div className="hero-orbs" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <div className="hero-top">
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="hero-pills">
              <span className="hero-pill strong">Vanta Client</span>
              <span className="hero-pill">{loaderLine(selected)}</span>
            </div>
            <h1 className="ellipsis">{hello}</h1>
            <div className="hero-sub">
              {selected.installed || task ? `Minecraft ${selected.mcVersion} is ready.` : `Minecraft ${selected.mcVersion} installs when you press Play.`}
            </div>
            <div className="hero-meta">
              {selected.lastPlayed ? `Last played ${ago(selected.lastPlayed).toLowerCase()}` : 'Never played'} · {duration(selected.playTime)} played
            </div>
          </div>
          <button className="icon-btn" title="Customise the Home card" onClick={() => openModal(<HomeCard inst={selected} />)}>
            <Pencil size={16} />
          </button>
        </div>
        <div className="hero-bottom">
          {live ? (
            <button className="play-btn stop" disabled={session?.status === 'stopping'} onClick={() => run(() => api.stopGame(selected.id))}>
              {launching || session?.status === 'stopping' ? <span className="spinner" /> : <Square size={16} fill="currentColor" />}
              {launching ? 'STARTING…' : session?.status === 'stopping' ? 'CLOSING…' : 'STOP'}
            </button>
          ) : (
            <button
              className="play-btn"
              disabled={!!task}
              onClick={() => {
                if (!account) {
                  openModal(<SignIn />)
                  return
                }
                setShowConsole(false)
                void run(() => api.launch(selected.id))
              }}
            >
              <Play size={18} fill="currentColor" />
              {task ? 'INSTALLING…' : selected.installed ? 'PLAY' : 'INSTALL & PLAY'}
            </button>
          )}
          {selected.loader !== 'vanilla' && (
            <button className="hero-pill-btn" title="This instance's mods" onClick={() => go('mods', { modsTab: 'installed' })}>
              <Box size={15} /> Mods
            </button>
          )}
          <button className="hero-pill-btn" onClick={() => run(() => api.openFolder('gamedir', selected.id))}>
            <Folder size={15} /> Game folder
          </button>
          <button className={cls('hero-pill-btn', showConsole && 'on')} onClick={() => setShowConsole((s) => !s)}>
            <Terminal size={15} /> Console
          </button>
        </div>
        {task && (
          <div style={{ marginTop: 18, position: 'relative' }}>
            <div className="row" style={{ marginBottom: 6, fontSize: 12.5 }}>
              <span className="grow muted">{task.stage}</span>
              {task.total > 1 && (
                <span className="mono faint">
                  {task.done}/{task.total}
                </span>
              )}
              {task.cancellable && (
                <button className="btn ghost sm" onClick={() => api.cancelTask(task.id)}>
                  Cancel
                </button>
              )}
            </div>
            <Progress done={task.done} total={task.total} />
          </div>
        )}
      </div>

      {crashed && session && (
        <div className="notice bad" style={{ marginTop: 14 }}>
          <AlertTriangle size={16} />
          <div className="grow">
            <div style={{ fontWeight: 650, color: 'var(--text)' }}>Minecraft {session.exitCode != null ? `exited with code ${session.exitCode}` : 'failed to start'}</div>
            <div>{session.problem}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => setShowConsole(true)}>
                <Terminal size={13} /> Console
              </button>
              {session.crashReport && (
                <button className="btn sm" onClick={() => run(() => api.openCrashReport(session.crashReport!))}>
                  <FileText size={13} /> Crash report
                </button>
              )}
              <button className="btn sm" onClick={() => run(() => api.repairInstance(selected.id))}>
                <Wrench size={13} /> Repair files
              </button>
              <button className="btn ghost sm" onClick={() => api.clearGameSession(selected.id)}>
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {showConsole && (
        <div style={{ marginTop: 14 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 className="grow" style={{ margin: 0 }}>
              Console
            </h2>
            <button className="btn ghost sm" onClick={() => navigator.clipboard.writeText(lines.map((l) => l.text).join('\n'))}>
              Copy
            </button>
            <button className="icon-btn" onClick={() => setShowConsole(false)}>
              <X size={15} />
            </button>
          </div>
          <div className="console" ref={consoleRef} style={{ height: 300 }}>
            {lines.length === 0 && <span className="faint">No output yet. Start the game to see its log here.</span>}
            {lines.map((l, i) => (
              <div key={i} className={l.stream}>
                {l.text}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="tiles-box">
      <div className="tiles">
        <Tile
          icon={<Plus size={22} />}
          color="accent"
          title="Add mods"
          sub={selected.loader === 'vanilla' ? 'Needs a modded instance' : 'Browse Modrinth'}
          disabled={selected.loader === 'vanilla'}
          onClick={() => go('mods', { modsTab: 'browse' })}
        />
        <Tile
          icon={<Users size={22} />}
          color="blue"
          title="Friends"
          sub={
            social.connection !== 'online'
              ? 'Add & chat'
              : social.incoming.length
                ? `${social.incoming.length} request${social.incoming.length > 1 ? 's' : ''}`
                : `${social.friends.filter((f) => f.state !== 'offline').length} online`
          }
          onClick={() => go('friends')}
        />
        <Tile
          icon={<Wifi size={22} />}
          color={wifi?.scansOff ? 'green' : 'amber'}
          title="Wi-Fi mode"
          sub={!wifi ? '…' : !wifi.enabled ? 'Off' : !wifi.helperInstalled ? 'Not set up' : wifi.scansOff ? 'Active now' : 'On when you play'}
          onClick={() => go('settings', { settingsTab: 'network' })}
        />
        <Tile
          icon={<Gamepad2 size={22} />}
          color="green"
          title="Bedrock"
          sub={bedrock === undefined ? '…' : !bedrock.installed ? 'Not installed' : bedrockRunning ? 'Running now' : 'Play Bedrock Edition'}
          onClick={() => go('bedrock')}
        />
      </div>
      </div>

      <Servers inst={selected} />
      <div className="home-stack">
        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 className="grow" style={{ margin: 0 }}>
              Recent screenshots
            </h2>
            <button className="btn ghost sm" onClick={() => go('screenshots')}>
              View all
            </button>
          </div>
          {shots.length ? (
            <div className="shot-strip">
              {shots.map((s) => (thumbs[s.path] ? <img key={s.path} src={thumbs[s.path]} onClick={() => go('screenshots')} alt="" /> : <div key={s.path} className="skeleton" style={{ aspectRatio: '16/9' }} />))}
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 12.5, padding: '18px 0' }}>
              <Camera size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              Press <span className="kbd">F2</span> in game to take a screenshot. They show up here automatically.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Tile({ icon, color, title, sub, onClick, disabled }: { icon: React.ReactNode; color: string; title: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className={cls('tile', color)} onClick={onClick} disabled={disabled}>
      <span className="tile-icon">{icon}</span>
      <span className="tile-text">
        <span className="tile-title">{title}</span>
        <span className="tile-sub">{sub}</span>
      </span>
    </button>
  )
}
