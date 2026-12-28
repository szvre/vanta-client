import { useEffect, useState } from 'react'
import {
  ArrowUpCircle,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Folder,
  Gamepad2,
  Users,
  Home,
  Image as ImageIcon,
  Minus,
  Pencil,
  Play,
  Plus,
  Settings as SettingsIcon,
  Shirt,
  Square,
  Trash2,
  Wifi,
  WifiOff,
  Wrench,
  X,
  LogOut,
  UserPlus, Server as ServerIcon } from 'lucide-react'
import type { BedrockRunning, GameSession, WifiModeStatus } from '@shared/types'
import { useStore, isActive, type Page } from '../lib/store'
import { api } from '../lib/api'
import { ago, cls, loaderLine, taskOf } from '../lib/format'
import { Confirm, Progress, SkinHead, useContextMenu, VantaMark } from './ui'
import { InstanceIcon } from './InstanceIcon'
import { CreateInstance } from '../dialogs/CreateInstance'
import { EditInstance } from '../dialogs/EditInstance'
import { FixInstance } from '../dialogs/FixInstance'
import { UpgradeInstance } from '../dialogs/UpgradeInstance'
import { SignIn } from '../dialogs/SignIn'

export function TitleBar() {
  const { tasks } = useStore()
  // an install and the mods it adds are one thing here
  const running = Object.values(tasks).filter((t, n, all) => t.status === 'running' && (!t.instanceId || all.findIndex((x) => x.status === 'running' && x.instanceId === t.instanceId) === n))
  const t = running[0]
  return (
    <div className="titlebar">
      <div className="brand">
        <VantaMark size={28} />
        <span className="words">
          VANTA <small>CLIENT</small>
        </span>
      </div>
      <div className="tb-center">
        {t && (
          <div className="task-pill" title={running.map((x) => `${x.title}: ${x.stage}`).join('\n')}>
            <span className="spinner" style={{ width: 12, height: 12 }} />
            <span className="ellipsis">
              {t.title} · {t.stage}
              {t.total > 1 ? ` ${Math.round((t.done / t.total) * 100)}%` : ''}
            </span>
            <div className="bar" style={{ width: 70 }}>
              <i style={{ width: `${t.total ? (t.done / t.total) * 100 : 0}%` }} />
            </div>
            {running.length > 1 && <span className="faint">+{running.length - 1}</span>}
            {t.cancellable && (
              <button className="icon-btn" style={{ width: 20, height: 20 }} title="Cancel" onClick={() => api.cancelTask(t.id)}>
                <X size={12} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="win-btns">
        <button onClick={() => api.windowControl('minimize')} aria-label="Minimise">
          <Minus size={15} />
        </button>
        <button onClick={() => api.windowControl('maximize')} aria-label="Maximise">
          <Square size={12} />
        </button>
        <button className="close" onClick={() => api.windowControl('close')} aria-label="Close">
          <X size={16} />
        </button>
      </div>
    </div>
  )
}

const NAV: { page: Page; label: string; icon: typeof Home }[] = [
  { page: 'home', label: 'Home', icon: Home },
  { page: 'mods', label: 'Mods', icon: Box },
  { page: 'skins', label: 'Skins', icon: Shirt },
  { page: 'screenshots', label: 'Screenshots', icon: ImageIcon },
  { page: 'friends', label: 'Friends', icon: Users },
  { page: 'servers', label: 'Servers', icon: ServerIcon },
  { page: 'bedrock', label: 'Bedrock', icon: Gamepad2 }
]

export function NavRail() {
  const { page, go, social } = useStore()
  const friendsBadge = social.incoming.length + social.friends.reduce((n, f) => n + (f.unread ?? 0), 0)
  return (
    <nav className="nav">
      {NAV.map((n) => (
        <button key={n.page} className={cls('nav-btn', page === n.page && 'active')} onClick={() => go(n.page)} aria-label={n.label}>
          <n.icon size={22} strokeWidth={1.8} />
          <span className="nav-label">{n.label}</span>
          <span className="tip">{n.label}</span>
          {n.page === 'friends' && friendsBadge > 0 && <span className="nav-badge">{friendsBadge > 9 ? '9+' : friendsBadge}</span>}
        </button>
      ))}
      <div className="grow" />
      <button className={cls('nav-btn', page === 'settings' && 'active')} onClick={() => go('settings')} aria-label="Settings">
        <SettingsIcon size={22} strokeWidth={1.8} />
        <span className="nav-label">Settings</span>
        <span className="tip">Settings</span>
      </button>
    </nav>
  )
}

function AccountSwitcher() {
  const { accounts, openModal, run, refreshAccounts } = useStore()
  const [open, setOpen] = useState(false)
  const active = accounts.accounts.find((a) => a.id === accounts.activeId)
  return (
    <div className="side-block">
      <div className="side-head">
        <span className="side-title">Playing as</span>
      </div>
      <div className="account-card">
        {active ? (
          <div className="account-current" onClick={() => setOpen((o) => !o)}>
            <SkinHead skinUrl={active.skinUrl} />
            <div className="grow">
              <div style={{ fontWeight: 650 }} className="ellipsis">
                {active.name}
              </div>
              <div className="faint" style={{ fontSize: 11.5 }}>
                {active.needsReauth ? <span style={{ color: 'var(--warn)' }}>Sign in again</span> : 'Minecraft account'}
              </div>
            </div>
            {open ? <ChevronUp size={16} className="muted" /> : <ChevronDown size={16} className="muted" />}
          </div>
        ) : (
          <div className="account-current" onClick={() => openModal(<SignIn />)}>
            <div className="head" style={{ display: 'grid', placeItems: 'center' }}>
              <UserPlus size={16} className="muted" />
            </div>
            <div className="grow">
              <div style={{ fontWeight: 650 }}>Add account</div>
              <div className="faint" style={{ fontSize: 11.5 }}>
                Sign in with Microsoft
              </div>
            </div>
          </div>
        )}
        {open && active && (
          <div className="account-list">
            {accounts.accounts.map((a) => (
              <div
                key={a.id}
                className="account-item"
                onClick={() => run(async () => {
                  await api.setActiveAccount(a.id)
                  await refreshAccounts()
                  setOpen(false)
                })}
              >
                <div className={cls('radio', a.id === accounts.activeId && 'on')} />
                <SkinHead skinUrl={a.skinUrl} size={24} className="sm" />
                <div className="grow ellipsis" style={{ fontWeight: a.id === accounts.activeId ? 650 : 500 }}>
                  {a.name}
                  {a.needsReauth && <span className="chip warn" style={{ marginLeft: 6 }}>expired</span>}
                </div>
                <button
                  className="icon-btn"
                  title="Remove account"
                  onClick={(e) => {
                    e.stopPropagation()
                    openModal(
                      <Confirm
                        title={`Remove ${a.name}?`}
                        body="Vanta forgets this account's sign-in. You can add it again any time."
                        confirmLabel="Remove"
                        danger
                        onConfirm={() => run(() => api.removeAccount(a.id))}
                      />
                    )
                  }}
                >
                  <LogOut size={14} />
                </button>
              </div>
            ))}
            <button className="btn ghost sm" style={{ justifyContent: 'flex-start', marginTop: 2 }} onClick={() => openModal(<SignIn />)}>
              <Plus size={14} /> Add account
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function InstanceList() {
  const { instances, selected, select, sessions, tasks, openModal, run, go } = useStore()
  const menu = useContextMenu()
  const items = (id: string) => {
    const inst = instances.find((i) => i.id === id)!
    const live = isActive(sessions[id])
    return [
      live
        ? { label: starting(sessions[id]) ? 'Stop starting' : 'Stop game', icon: <Square size={14} />, onClick: () => run(() => api.stopGame(id)) }
        : { label: 'Play', icon: <Play size={14} />, onClick: () => run(() => api.launch(id)) },
      { sep: true },
      { label: 'Edit instance', icon: <Pencil size={14} />, onClick: () => openModal(<EditInstance inst={inst} />) },
      { label: 'Manage mods', icon: <Box size={14} />, onClick: () => (select(id), go('mods', { modsTab: 'installed' })) },
      { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => run(() => api.duplicateInstance(id), 'Instance duplicated') },
      { label: 'Open folder', icon: <Folder size={14} />, onClick: () => run(() => api.openFolder('gamedir', id)) },
      { label: 'Screenshots folder', icon: <Camera size={14} />, onClick: () => run(() => api.openFolder('screenshots', id)) },
      { label: 'Find and fix problems', icon: <Wrench size={14} />, onClick: () => openModal(<FixInstance inst={inst} />) },
      { label: 'Upgrade Minecraft version', icon: <ArrowUpCircle size={14} />, onClick: () => openModal(<UpgradeInstance inst={inst} />) },
      { sep: true },
      {
        label: 'Delete',
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () =>
          openModal(
            <Confirm
              title={`Delete ${inst.name}?`}
              body={
                <>
                  The instance folder (worlds, mods, screenshots, settings) moves to the Recycle Bin, so you can still restore it from there.
                  {inst.gameDir && ' Its custom game folder is not touched.'}
                </>
              }
              confirmLabel="Delete instance"
              danger
              onConfirm={() => run(() => api.deleteInstance(id), `${inst.name} moved to the Recycle Bin`)}
            />
          )
      }
    ]
  }
  return (
    <>
      <div className="side-block" style={{ paddingBottom: 6 }}>
        <div className="side-head">
          <span className="side-title">Instances</span>
          <button className="add-instance" title="Create, import or update an instance" onClick={() => openModal(<CreateInstance />)}>
            <Plus size={18} strokeWidth={2.4} />
          </button>
        </div>
      </div>
      <div className="instances">
        {instances.length === 0 && (
          <div className="empty" style={{ padding: '30px 10px' }}>
            <div className="faint" style={{ fontSize: 12.5 }}>
              No instances yet. Press <b>+</b> to create one or import a modpack.
            </div>
          </div>
        )}
        {instances.map((i) => {
          const live = isActive(sessions[i.id])
          const isStarting = starting(sessions[i.id])
          const isClosing = sessions[i.id]?.status === 'stopping'
          const task = taskOf(tasks, i.id)
          return (
            <div
              key={i.id}
              className={cls('inst-row', selected?.id === i.id && 'selected')}
              onClick={() => select(i.id)}
              onDoubleClick={() => !live && run(() => api.launch(i.id))}
              onContextMenu={(e) => (select(i.id), menu.open(e, items(i.id)))}
            >
              <InstanceIcon inst={i} size={38} />
              <div className="meta">
                <div className="name ellipsis">{i.name}</div>
                {task ? (
                  <div style={{ marginTop: 5 }}>
                    <Progress done={task.done} total={task.total} />
                  </div>
                ) : (
                  <div className="info ellipsis">
                    {isStarting ? (
                      <span style={{ color: 'var(--warn)' }}>Starting…</span>
                    ) : isClosing ? (
                      <span className="muted">Closing…</span>
                    ) : live ? (
                      <span style={{ color: 'var(--ok)' }}>
                        <span className="live-dot" style={{ marginRight: 6, width: 6, height: 6 }} />
                        Playing
                      </span>
                    ) : (
                      <>
                        {loaderLine(i)} · {i.installed ? ago(i.lastPlayed) : 'Not installed'}
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                className={cls('inst-play', isStarting || isClosing ? 'starting' : live && 'live')}
                title={isStarting ? 'Starting: click to stop' : isClosing ? 'Closing (saving your world)' : live ? 'Stop the game' : 'Play'}
                disabled={isClosing}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  void run(() => (live ? api.stopGame(i.id) : api.launch(i.id)))
                }}
              >
                {isStarting ? (
                  <>
                    <span className="spinner" /> Starting
                  </>
                ) : isClosing ? (
                  <>
                    <span className="spinner" /> Closing
                  </>
                ) : live ? (
                  <>
                    <Square size={11} fill="currentColor" /> Stop
                  </>
                ) : (
                  <>
                    <Play size={11} fill="currentColor" /> Play
                  </>
                )}
              </button>
            </div>
          )
        })}
      </div>
      {menu.node}
    </>
  )
}

function starting(s?: GameSession): boolean {
  return s?.status === 'preparing' || s?.status === 'launching'
}

function SideStatus() {
  const { wifiTick, go, sessions, instances } = useStore()
  const [wifi, setWifi] = useState<WifiModeStatus>()
  const [bedrockState, setBedrockState] = useState<BedrockRunning['state']>('idle')
  const bedrock = bedrockState !== 'idle'
  useEffect(() => {
    let dead = false
    const check = () => api.bedrockRunning().then((b) => !dead && setBedrockState(b.state)).catch(() => undefined)
    void check()
    const t = setInterval(() => document.visibilityState === 'visible' && void check(), 5000)
    return () => {
      dead = true
      clearInterval(t)
    }
  }, [])
  useEffect(() => {
    let dead = false
    api.wifiStatus().then((s) => !dead && setWifi(s)).catch(() => undefined)
    return () => {
      dead = true
    }
  }, [wifiTick])
  const active = Object.values(sessions).filter(isActive)
  const nameOf = (id: string) => instances.find((i) => i.id === id)?.name ?? id
  const javaText =
    active.length === 0
      ? ''
      : active.length === 1
        ? `${starting(active[0]) ? 'Starting' : active[0].status === 'stopping' ? 'Closing' : 'Playing'} ${nameOf(active[0].instanceId)}`
        : `${active.length} Java games running`
  const gameText = [javaText, bedrock ? { starting: 'Starting Bedrock', running: 'Bedrock running', stopping: 'Closing Bedrock', idle: '' }[bedrockState] : ''].filter(Boolean).join(' · ')
  const anyStarting = active.some(starting) || bedrockState === 'starting'
  const playing = active.length + (bedrock ? 1 : 0)
  let dot = 'off'
  let text = 'Wi-Fi mode'
  if (wifi) {
    if (!wifi.supported) text = 'Wi-Fi mode: Windows only'
    else if (!wifi.enabled) text = 'Wi-Fi mode off'
    else if (!wifi.helperInstalled) ((dot = 'warn'), (text = 'Wi-Fi mode: set up needed'))
    else if (!wifi.helperRunning) ((dot = 'warn'), (text = 'Wi-Fi mode helper not running'))
    else if (wifi.wifiAdapters.length === 0) ((dot = 'off'), (text = 'Wi-Fi mode idle (no Wi-Fi adapter)'))
    else if (wifi.scansOff) ((dot = 'ok'), (text = 'Wi-Fi mode active: scans paused'))
    else ((dot = 'ok'), (text = 'Wi-Fi mode ready'))
  }
  return (
    <div className="side-foot">
      <div className="status-line" onClick={() => go('settings', { settingsTab: 'network' })} title="Network settings">
        {wifi?.scansOff ? <Wifi size={14} /> : wifi?.enabled ? <Wifi size={14} className="muted" /> : <WifiOff size={14} className="muted" />}
        <span className="grow ellipsis">{text}</span>
        <span className={cls('dot', dot)} />
      </div>
      {(playing > 0 || anyStarting) && <div className="status-line" style={{ cursor: 'default' }}>
        {anyStarting ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Gamepad2 size={14} />}
        <span className="grow ellipsis" title={gameText}>{gameText}</span>
        {playing > 0 && !anyStarting && <span className="live-dot" />}
      </div>}
    </div>
  )
}

export function RightSidebar() {
  return (
    <aside className="side">
      <AccountSwitcher />
      <InstanceList />
      <SideStatus />
    </aside>
  )
}
