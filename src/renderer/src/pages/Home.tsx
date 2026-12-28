import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Folder, Gamepad2, Pencil, Play, Plus, Square, Terminal, Users, Wifi, X } from 'lucide-react'
import type { BedrockStatus, WifiModeStatus } from '@shared/types'
import { api } from '../lib/api'
import { useStore, isActive } from '../lib/store'
import { useKept } from '../lib/kept'
import { ago, cls, duration, loaderLine, taskOf } from '../lib/format'
import { Empty, Progress, VantaMark } from '../components/ui'
import { greeting } from '../lib/i18n'
import { CreateInstance } from '../dialogs/CreateInstance'
import { HomeCard } from '../dialogs/HomeCard'
import { SignIn } from '../dialogs/SignIn'
import { Servers } from '../components/Servers'
import { Trouble } from '../components/Trouble'

export function Home() {
  const { social, settings, selected, sessions, tasks, run, openModal, accounts, go, consoleOf, consoleVersion, wifiTick } = useStore()
  const [heroImg, setHeroImg] = useKept<string | undefined>('home.hero', undefined)
  useEffect(() => {
    const load = (): void => void api.getHeroImage().then(setHeroImg).catch(() => setHeroImg(undefined))
    load()
    window.addEventListener('vanta-hero-image', load)
    return () => window.removeEventListener('vanta-hero-image', load)
  }, [settings?.heroStyle])
  const heroStyle = settings?.heroStyle === 'image' && !heroImg ? 'glow' : (settings?.heroStyle ?? 'glow')
  const [showConsole, setShowConsole] = useState(false)
  const [wifi, setWifi] = useKept<WifiModeStatus | undefined>('home.wifi', undefined)
  const consoleRef = useRef<HTMLDivElement>(null)

  const session = selected ? sessions[selected.id] : undefined
  const live = isActive(session)
  const task = taskOf(tasks, selected?.id)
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

  const [bedrock, setBedrock] = useKept<BedrockStatus | undefined>('home.bedrock', undefined)
  const [bedrockRunning, setBedrockRunning] = useKept('home.bedrockRunning', false)
  useEffect(() => {
    let dead = false
    api.bedrockStatus().then((b) => !dead && (setBedrock(b), setBedrockRunning(!!b.running))).catch(() => undefined)
    const t = setInterval(() => document.visibilityState === 'visible' && api.bedrockRunning().then((r) => !dead && setBedrockRunning(r.running)).catch(() => undefined), 5000)
    return () => {
      dead = true
      clearInterval(t)
    }
  }, [])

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
          <div className="grow hero-hello" style={{ minWidth: 0 }}>
            <div className="hero-pills">
              <span className="hero-pill">{loaderLine(selected)}</span>
            </div>
            <h1>{hello}</h1>
            <div className="hero-sub">
              {task && !selected.lastPlayed
                ? `Getting Minecraft ${selected.mcVersion} ready.`
                : !selected.installed && !task
                ? `Minecraft ${selected.mcVersion} installs when you press Play.`
                : selected.lastPlayed
                  ? `Last played ${ago(selected.lastPlayed).toLowerCase()} · ${duration(selected.playTime)} played`
                  : `Minecraft ${selected.mcVersion} is ready.`}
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
              className={cls('play-btn', (!!task || !selected.installed) && 'long')}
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
        <Trouble inst={selected} session={session} onConsole={() => setShowConsole(true)} />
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
          icon={<Gamepad2 size={22} />}
          color="green"
          title="Bedrock"
          sub={bedrock === undefined ? '…' : !bedrock.installed ? 'Not installed' : bedrockRunning ? 'Running now' : 'Ready to play'}
          onClick={() => go('bedrock')}
        />
        <Tile
          icon={<Wifi size={22} />}
          color={wifi?.scansOff ? 'green' : 'amber'}
          title="Wi-Fi mode"
          sub={!wifi ? '…' : !wifi.enabled ? 'Off' : !wifi.helperInstalled ? 'Not set up' : wifi.scansOff ? 'Active now' : 'On when you play'}
          onClick={() => go('settings', { settingsTab: 'network' })}
        />
      </div>
      </div>

      <Servers inst={selected} />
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
