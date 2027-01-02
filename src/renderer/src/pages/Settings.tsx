/// <reference types="vite/client" />
import { useEffect, useState } from 'react'
import {
  Activity,
  Gauge,
  HardDrive,
  Info,
  LayoutGrid,
  Network,
  Palette,
  Shield,
  SlidersHorizontal,
  Users,
  Wifi,
  RefreshCw,
  FolderOpen,
  Trash2,
  Plus,
  ExternalLink,
  ChevronDown,
  Crosshair,
  ChevronUp,
  Monitor
} from 'lucide-react'
import type { JavaInstall, Settings as S, SystemStats, WifiModeStatus } from '@shared/types'
import { MENU_DESIGNS, THEMES, christmasSeason } from '@shared/types'
import { api } from '../lib/api'
import { LANGUAGES } from '../lib/i18n'
import { useStore } from '../lib/store'
import { cls } from '../lib/format'
import { Confirm, Notice, Seg, Slider, SkinHead, Toggle } from '../components/ui'
import { SignIn } from '../dialogs/SignIn'
import { Aim } from './Aim'

const TABS = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'interface', label: 'Appearance', icon: Palette },
  { id: 'menu', label: 'Main menu', icon: Monitor },
  { id: 'minecraft', label: 'Minecraft', icon: LayoutGrid },
  { id: 'performance', label: 'Performance', icon: Gauge },
  { id: 'aim', label: 'Aim trainer', icon: Crosshair },
  { id: 'network', label: 'Network', icon: Network },
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'about', label: 'About', icon: Info }
]

/** Interface size: moves freely while dragging, applies when released (resizing mid-drag would move the slider). */
function ScaleSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const commit = (): void => {
    if (v !== value) onCommit(v)
  }
  const p = ((v - 75) / (150 - 75)) * 100
  return (
    <div className="row" style={{ gap: 12, alignItems: 'center' }}>
      <input
        type="range"
        className="slider"
        style={{ width: 220, ['--p' as string]: `${p}%` }}
        min={75}
        max={150}
        step={5}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="mono" style={{ width: 44, textAlign: 'right', fontWeight: 650 }}>
        {v}%
      </span>
      <button className="btn ghost sm" disabled={value === 115 && v === 115} onClick={() => (setV(115), onCommit(115))}>
        Reset
      </button>
    </div>
  )
}

const FRAME_COLOURS = ['#000000', '#101014', '#1a1a20', '#0e1726', '#0c1d2b', '#0f2019', '#22140c', '#2a0f14', '#1d1030', '#2a2410']
const BUTTON_BGS = ['#1d1d23', '#26262e', '#2f2f38', '#1b2433', '#1f2e2a', '#2e2219', '#2a1d2e']
const ACCENTS = ['#7c8cff', '#a78bfa', '#c084fc', '#e879f9', '#f472b6', '#fb7185', '#ef4444', '#fb923c', '#f59e0b', '#facc15', '#a3e635', '#4ade80', '#34d399', '#5eead4', '#22d3ee', '#38bdf8', '#60a5fa', '#e5e7eb']

function Row({ t, d, children }: { t: string; d?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="setting">
      <div className="txt">
        <div className="t">{t}</div>
        {d && <div className="d">{d}</div>}
      </div>
      <div className="ctl">{children}</div>
    </div>
  )
}

export function Settings() {
  const { settings, settingsTab, go } = useStore()
  const tab = settingsTab
  if (!settings) return null
  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Settings</h1>
          <div className="sub">Everything is saved as you change it.</div>
        </div>
      </div>
      <div className="settings-layout">
        <div className="settings-nav">
          {TABS.map((t) => (
            <button key={t.id} className={cls(tab === t.id && 'on')} onClick={() => go('settings', { settingsTab: t.id })}>
              <t.icon size={15} /> {t.label}
            </button>
          ))}
        </div>
        {tab === 'aim' ? (
          <Aim />
        ) : (
        <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {tab === 'general' && <General s={settings} />}
          {tab === 'menu' && <MainMenuTab s={settings} />}
          {tab === 'minecraft' && <Minecraft s={settings} />}
          {tab === 'performance' && <Performance s={settings} />}
          {tab === 'network' && <NetworkTab s={settings} />}
          {tab === 'accounts' && <AccountsTab s={settings} />}
          {tab === 'storage' && <Storage />}
          {tab === 'interface' && <Interface s={settings} />}
          {tab === 'about' && <About />}
        </div>
        )}
      </div>
    </div>
  )
}

function General({ s }: { s: S }) {
  const { saveSettings } = useStore()
  return (
    <>
      <Row t="Language" d="English or German.">
        <select className="select no-translate" style={{ width: 160 }} value={s.language} onChange={(e) => saveSettings({ language: e.target.value as S['language'] })}>
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Row>
      <Row t="Start with Windows">
        <Toggle on={s.openOnStartup} onChange={(v) => saveSettings({ openOnStartup: v })} />
      </Row>
      <Row t="When a game starts" d="Keep open: Minecraft opens in front of Vanta. Minimise or hide frees a little CPU and GPU; Vanta comes back when the game closes or crashes.">
        <select className="select" style={{ width: 260 }} value={s.closeOnLaunch} onChange={(e) => saveSettings({ closeOnLaunch: e.target.value as S['closeOnLaunch'] })}>
          <option value="keep">Keep Vanta open</option>
          <option value="minimize">Minimise Vanta</option>
          <option value="tray">Hide to the tray</option>
        </select>
      </Row>
      <Row t="Notifications" d="Pop-ups for finished installs, crashes and updates.">
        <Toggle on={s.notifications} onChange={(v) => saveSettings({ notifications: v })} />
      </Row>
    </>
  )
}

const MENU_PICTURES = import.meta.glob<string>('../assets/menus/*.webp', { eager: true, query: '?url', import: 'default' })

/** The design of Minecraft's main menu with the Vanta client. Running games follow at once. */
function MainMenuTab({ s }: { s: S }) {
  const { saveSettings } = useStore()
  return (
    <div className="setting" style={{ display: 'block' }}>
      <div className="t">Main menu in Minecraft</div>
      <div className="d" style={{ marginBottom: 14 }}>
        Pick the design you see when Minecraft opens. It also changes in a game that is already running.
      </div>
      <div className="menu-grid">
        {MENU_DESIGNS.map((m) => (
          <button key={m.id} className={cls('menu-card', s.menuDesign === m.id && 'on')} aria-pressed={s.menuDesign === m.id} onClick={() => saveSettings({ menuDesign: m.id })}>
            <img src={MENU_PICTURES[`../assets/menus/${m.id}.webp`]} alt="" draggable={false} />
            <span className="menu-name">
              <span className={cls('radio', s.menuDesign === m.id && 'on')} />
              {m.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Minecraft({ s }: { s: S }) {
  const { saveSettings, instances, info } = useStore()
  const [javas, setJavas] = useState<JavaInstall[]>()
  useEffect(() => {
    api.detectJava().then(setJavas).catch(() => setJavas([]))
  }, [])
  const total = info?.totalMemoryMb ?? 16384
  return (
    <>
      <Row t="Default instance" d="Selected when Vanta opens.">
        <select className="select" style={{ width: 220 }} value={s.defaultInstanceId ?? ''} onChange={(e) => saveSettings({ defaultInstanceId: e.target.value || undefined })}>
          <option value="">Last used</option>
          {instances.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </Row>
      <Row t="Java runtime" d="Automatic uses Mojang's official runtime for each version (Java 8, 17, 21 or 25 as needed).">
        <select className="select" style={{ width: 280 }} value={s.defaultJavaPath ?? ''} onChange={(e) => saveSettings({ defaultJavaPath: e.target.value || undefined })}>
          <option value="">Automatic (recommended)</option>
          {javas?.map((j) => (
            <option key={j.path} value={j.path}>
              Java {j.major} · {j.version} ({j.source})
            </option>
          ))}
        </select>
      </Row>
      <div className="setting" style={{ display: 'block' }}>
        <div className="row">
          <div className="txt">
            <div className="t">Default memory</div>
            <div className="d">For new instances. Each instance can override it.</div>
          </div>
          <span className="mono">{(s.defaultMemoryMb / 1024).toFixed(1)} GB</span>
        </div>
        <div style={{ marginTop: 10 }}>
          <Slider value={s.defaultMemoryMb} min={1024} max={Math.max(4096, Math.min(32768, total - 2048))} step={512} onChange={(v) => saveSettings({ defaultMemoryMb: v })} />
        </div>
      </div>
      <div className="setting" style={{ display: 'block' }}>
        <div className="t">JVM arguments (all instances)</div>
        <div className="d" style={{ marginBottom: 8 }}>
          Added after the performance profile's flags. Leave empty unless you know you need something.
        </div>
        <textarea className="input" rows={2} defaultValue={s.defaultJvmArgs} onBlur={(e) => saveSettings({ defaultJvmArgs: e.target.value })} />
      </div>
      <Row t="Game window size">
        <div className="row" style={{ gap: 6 }}>
          <input className="input" style={{ width: 80 }} type="number" defaultValue={s.defaultResolution.width} onBlur={(e) => saveSettings({ defaultResolution: { ...s.defaultResolution, width: Number(e.target.value) || 1280 } })} />
          <span className="muted">×</span>
          <input className="input" style={{ width: 80 }} type="number" defaultValue={s.defaultResolution.height} onBlur={(e) => saveSettings({ defaultResolution: { ...s.defaultResolution, height: Number(e.target.value) || 720 } })} />
        </div>
      </Row>
      <Row t="Start in fullscreen">
        <Toggle on={s.defaultResolution.fullscreen} onChange={(v) => saveSettings({ defaultResolution: { ...s.defaultResolution, fullscreen: v } })} />
      </Row>
      <Row t="Show snapshots by default" d="In the version list when creating instances.">
        <Toggle on={s.showSnapshots} onChange={(v) => saveSettings({ showSnapshots: v })} />
      </Row>
    </>
  )
}

function Performance({ s }: { s: S }) {
  const { saveSettings } = useStore()
  const [stats, setStats] = useState<SystemStats>()
  useEffect(() => {
    if (!s.monitorEnabled) return
    void api.systemStats()
    const t = setInterval(() => api.systemStats().then(setStats).catch(() => undefined), 2000)
    return () => clearInterval(t)
  }, [s.monitorEnabled])
  const profiles = [
    { v: 'competitive', t: 'Competitive', d: 'High FPS settings, plus the game runs at above-normal Windows priority so background apps take less frame time.' },
    { v: 'high-fps', t: 'High FPS', d: 'Java memory cleanup tuned for short, even pauses. Measured smoother on servers than the alternatives.' },
    { v: 'balanced', t: 'Balanced', d: "Java's standard memory settings. Good for most PCs and modpacks." },
    { v: 'custom', t: 'Custom', d: 'Only your own JVM arguments.' }
  ] as const
  return (
    <>
      <div className="setting" style={{ display: 'block' }}>
        <div className="t" style={{ marginBottom: 10 }}>
          Performance profile
        </div>
        <div className="col" style={{ gap: 8 }}>
          {profiles.map((p) => (
            <div key={p.v} className={cls('preset')} style={{ textAlign: 'left', display: 'flex', gap: 12, alignItems: 'center', borderColor: s.performanceProfile === p.v ? 'var(--accent-line)' : undefined, background: s.performanceProfile === p.v ? 'var(--accent-soft)' : undefined }} onClick={() => saveSettings({ performanceProfile: p.v })}>
              <div className={cls('radio', s.performanceProfile === p.v && 'on')} />
              <div>
                <div style={{ fontWeight: 600 }}>{p.t}</div>
                <div className="hint">{p.d}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="hint" style={{ marginTop: 10 }}>
          Profiles change how Java manages memory (stutter), not Minecraft's rendering.
        </div>
      </div>
      <Row t="Speed mods in every instance" d="Every Fabric, NeoForge and Forge instance gets Sodium, Lithium, FerriteCore, EntityCulling, ImmediatelyFast, ModernFix and Krypton (or the ones made for its loader and version). Delete or switch one off and it stays that way.">
        <Toggle on={s.autoPerfMods !== false} onChange={(v) => saveSettings({ autoPerfMods: v })} />
      </Row>
      <Row t="The game goes before heavy programs" d="Programs that keep your processor busy, like a render or a big export, make way for Minecraft while you play. Without this the picture can stutter although the FPS are high. Nothing is closed; it all goes back when you stop playing.">
        <Toggle on={s.quietHeavy !== false} onChange={(v) => saveSettings({ quietHeavy: v })} />
      </Row>
      <Row t="Quiet background apps while playing" d="Other programs drop to below-normal priority so the game gets the CPU first. Nothing is closed; it all goes back when you stop playing. Windows' own programs, Discord, Medal, OBS, music, voice and overlay apps are left alone. Leave this off if the picture stutters while the FPS stay high.">
        <Toggle on={s.quietBackground ?? false} onChange={(v) => saveSettings({ quietBackground: v })} />
      </Row>
      <Row t="Heavy mods box" d="Names installed mods that cost a lot of FPS, on Mods, Installed.">
        <Toggle on={s.fpsTips !== false} onChange={(v) => saveSettings({ fpsTips: v })} />
      </Row>
      <Row t="Launcher system monitor" d="Shows PC CPU and RAM here. Polls every 2 s, only while this page is open.">
        <Toggle on={s.monitorEnabled} onChange={(v) => saveSettings({ monitorEnabled: v })} />
      </Row>
      {s.monitorEnabled && stats && (
        <div className="row" style={{ gap: 24, padding: '8px 0 14px' }}>
          <div className="stat">
            <span className="k">CPU</span>
            <span className="v">{stats.cpuPercent}%</span>
          </div>
          <div className="stat">
            <span className="k">RAM used</span>
            <span className="v">
              {(stats.memUsedMb / 1024).toFixed(1)} / {(stats.memTotalMb / 1024).toFixed(0)} GB
            </span>
          </div>
        </div>
      )}
      <Row t="Parallel downloads" d="How many files download at once. Lower it on slow connections.">
        <div style={{ width: 200 }} className="row">
          <Slider value={s.maxConcurrentDownloads} min={2} max={24} onChange={(v) => saveSettings({ maxConcurrentDownloads: v })} />
          <span className="mono">{s.maxConcurrentDownloads}</span>
        </div>
      </Row>
    </>
  )
}

function NetworkTab({ s }: { s: S }) {
  const { saveSettings, wifiTick, run, openModal } = useStore()
  const [st, setSt] = useState<WifiModeStatus & { needsUpdate: boolean; bundledVersion: string }>()
  const [busy, setBusy] = useState(false)
  const [diag, setDiag] = useState<{ target: string; samples: number[]; lossPercent: number }[]>()
  const [diagBusy, setDiagBusy] = useState(false)
  const load = () => api.wifiStatus().then(setSt).catch(() => undefined)
  useEffect(() => {
    void load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [wifiTick])

  const install = async (removeLegacy: boolean) => {
    setBusy(true)
    await run(async () => setSt({ ...(await api.installWifiHelper(removeLegacy)), needsUpdate: false, bundledVersion: st?.bundledVersion ?? '' }))
    setBusy(false)
    void load()
  }

  return (
    <>
      <div className="setting" style={{ display: 'block' }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="mod-icon" style={{ width: 44, height: 44, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Wifi size={20} />
          </div>
          <div className="grow">
            <div className="t" style={{ fontSize: 15 }}>
              Wi-Fi mode
            </div>
            <div className="d">
              Windows scans for Wi-Fi networks in the background every few minutes, and on many adapters each scan causes a few seconds of 300-500 ms ping. While a
              game you started from Vanta is running, Wi-Fi mode pauses those background scans, and turns them back on later, when that can't interrupt your connection (for example when nobody is at the PC). If Wi-Fi drops mid-game,
              scans are turned back on at once so Windows can reconnect. Nothing else about your network is changed, and ping is never faked.
            </div>
          </div>
          <Toggle on={s.wifiMode.enabled} onChange={(v) => saveSettings({ wifiMode: { ...s.wifiMode, enabled: v } })} />
        </div>
      </div>

      {st && !st.supported && <Notice kind="warn">Wi-Fi mode is available on Windows only.</Notice>}

      {st?.supported && (
        <>
          <Row
            t="Status"
            d={
              !st.helperInstalled
                ? 'Needs a one-time setup (see below).'
                : !st.helperRunning
                  ? 'The helper is installed but not responding. It starts with Windows; reinstalling restarts it.'
                  : st.wifiAdapters.length === 0
                    ? 'No Wi-Fi adapter found (on Ethernet?). Nothing to do: Ethernet has no background scans.'
                    : st.scansOff
                      ? `Active: background scans paused on ${st.wifiAdapters.join(', ')} while you play.`
                      : `Ready on ${st.wifiAdapters.join(', ')}. Turns on by itself when you start a game.`
            }
          >
            <span className={cls('chip', st.scansOff ? 'ok' : st.helperRunning ? 'accent' : 'warn')}>
              {st.scansOff ? 'Active' : st.helperRunning ? (s.wifiMode.enabled ? 'Ready' : 'Off') : st.helperInstalled ? 'Not running' : 'Not set up'}
            </span>
          </Row>

          {!st.helperInstalled && (
            <div className="setting" style={{ display: 'block' }}>
              <Notice kind="info">
                <b>One-time setup (administrator):</b> changing Windows' Wi-Fi scanning needs admin rights. Instead of running Vanta as administrator, Vanta installs a
                small helper (a PowerShell script in Program Files, run by Windows' Task Scheduler) once. You'll see one Windows prompt. After that Vanta never asks
                again, and the launcher itself always runs as a normal user.
              </Notice>
              {st.legacyTaskInstalled && (
                <div style={{ marginTop: 10 }}>
                  <Notice kind="warn">
                    Your older standalone <b>Minecraft Wi-Fi auto mode</b> task is installed. It does the same job for every Minecraft launcher. Replacing it with the Vanta
                    helper avoids two watchers switching the same setting. To keep covering other launchers, set "Applies to" to "Any Minecraft client" afterwards.
                  </Notice>
                </div>
              )}
              <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                {st.legacyTaskInstalled && (
                  <button className="btn" disabled={busy} onClick={() => install(false)}>
                    Install next to the old task
                  </button>
                )}
                <button className="btn primary" disabled={busy} onClick={() => install(st.legacyTaskInstalled)}>
                  {busy ? <span className="spinner" /> : <Shield size={15} />}
                  {st.legacyTaskInstalled ? 'Set up and replace old task' : 'Set up Wi-Fi mode'}
                </button>
              </div>
            </div>
          )}

          {st.helperInstalled && st.needsUpdate && (
            <Row t="Helper update" d={`Installed ${st.helperVersion}, this Vanta has ${st.bundledVersion}.`}>
              <button className="btn primary" disabled={busy} onClick={() => install(false)}>
                Update helper
              </button>
            </Row>
          )}

          <Row t="Applies to" d="Vanta games only (default), or any Minecraft client: other launchers and Bedrock too, like the original auto mode.">
            <Seg value={s.wifiMode.scope} onChange={(v) => saveSettings({ wifiMode: { ...s.wifiMode, scope: v } })} options={[{ v: 'vanta', label: 'Vanta games' }, { v: 'any', label: 'Any Minecraft' }]} />
          </Row>

          {st.helperInstalled && (
            <Row t="Restore Wi-Fi now" d="Turns background scanning back on right away (for example to switch networks mid-game). It pauses again with the next game.">
              <button className="btn" onClick={() => run(() => api.restoreWifi(), 'Wi-Fi scans back on')}>
                Restore now
              </button>
            </Row>
          )}

          {st.helperInstalled && (
            <div className="setting" style={{ display: 'block' }}>
              <div className="row" style={{ marginBottom: 8 }}>
                <div className="t grow">Activity log</div>
                <button className="icon-btn" onClick={load} title="Refresh">
                  <RefreshCw size={14} />
                </button>
              </div>
              <div className="console" style={{ maxHeight: 180 }}>
                {st.log.length === 0 ? <span className="faint">No activity yet.</span> : st.log.slice().reverse().map((l, i) => <div key={i} className="out">{l}</div>)}
              </div>
            </div>
          )}

          <div className="setting" style={{ display: 'block' }}>
            <div className="row">
              <div className="txt">
                <div className="t">Network check</div>
                <div className="d">10 real pings to your router and to 1.1.1.1. A slow router ping means a local Wi-Fi problem; a slow internet ping with a fast router ping means your ISP or the route.</div>
              </div>
              <button
                className="btn"
                disabled={diagBusy}
                onClick={async () => {
                  setDiagBusy(true)
                  setDiag(await api.networkDiagnostics().catch(() => []))
                  setDiagBusy(false)
                }}
              >
                {diagBusy ? <span className="spinner" /> : <Activity size={14} />} Run check
              </button>
            </div>
            {diag && (
              <div className="col" style={{ marginTop: 12, gap: 10 }}>
                {diag.map((d) => {
                  const max = Math.max(...d.samples, 1)
                  const avg = d.samples.length ? Math.round(d.samples.reduce((a, b) => a + b, 0) / d.samples.length) : 0
                  return (
                    <div key={d.target} className="row" style={{ gap: 16 }}>
                      <div style={{ width: 170 }}>
                        <div style={{ fontWeight: 600 }}>{d.target}</div>
                        <div className="hint">
                          avg {avg} ms · max {d.samples.length ? max : '-'} ms · loss {d.lossPercent}%
                        </div>
                      </div>
                      <div className="ping-bars grow">
                        {d.samples.map((v, i) => (
                          <i key={i} style={{ height: `${Math.max(6, (v / max) * 100)}%`, background: v > 100 ? 'var(--bad)' : v > 40 ? 'var(--warn)' : 'var(--accent)' }} title={`${v} ms`} />
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {st.helperInstalled && (
            <Row t="Remove helper" d="Uninstalls the helper and turns Wi-Fi scanning back on. Needs one admin prompt.">
              <button
                className="btn danger"
                onClick={() =>
                  openModal(
                    <Confirm
                      title="Remove the Wi-Fi mode helper?"
                      body="Wi-Fi mode stops working until you set it up again. Background scanning is turned back on."
                      confirmLabel="Remove helper"
                      danger
                      onConfirm={async () => {
                        await run(() => api.uninstallWifiHelper(), 'Helper removed')
                        void load()
                      }}
                    />
                  )
                }
              >
                Remove
              </button>
            </Row>
          )}
        </>
      )}
    </>
  )
}

function AccountsTab({ s }: { s: S }) {
  const { accounts, openModal, run, saveSettings, info, refreshAccounts, social } = useStore()
  const [cid, setCid] = useState(s.msaClientId ?? '')
  const [svc, setSvc] = useState(s.serviceUrl ?? '')
  const [advanced, setAdvanced] = useState(!info?.msaConfigured)
  const active = accounts.accounts.find((a) => a.id === accounts.activeId)
  const conn =
    social.connection === 'online' ? 'Connected' : social.connection === 'connecting' ? 'Connecting…' : social.connection === 'disabled' ? 'Switched off' : social.connection === 'unconfigured' ? 'Not set up' : social.connection === 'no-account' ? 'Needs an account' : 'Offline'
  return (
    <>
      <div className="section-label" style={{ marginTop: 4 }}>Friends and online</div>
      <Row t="Vanta online service" d={<>Powers friends, chat and the Vanta logo in the tab list.{social.connection !== 'online' && social.connection !== 'disabled' && social.error && <span className="warn-text"> {social.error}</span>}</>}>
        <span className={cls('chip', social.connection === 'online' ? 'ok' : 'warn')}>{conn}</span>
      </Row>
      <Row t="Share the server I'm on with friends" d="Friends see which server you joined next to your status. Turn off to only show the game.">
        <Toggle on={social.me?.settings.shareServer ?? true} disabled={social.connection !== 'online'} onChange={(v) => run(() => api.socialSettings({ shareServer: v }))} />
      </Row>
      <div className="section-label" style={{ marginTop: 18 }}>Accounts</div>
      <div className="setting" style={{ display: 'block' }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="t grow">Microsoft accounts</div>
          <button className="btn" onClick={() => openModal(<SignIn />)}>
            <Plus size={14} /> Add account
          </button>
        </div>
        {accounts.accounts.length === 0 ? (
          <div className="muted">No accounts yet.</div>
        ) : (
          <div className="list">
            {accounts.accounts.map((a) => (
              <div key={a.id} className="list-item acc-item">
                <SkinHead skinUrl={a.skinUrl} size={30} />
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>{a.name}</div>
                </div>
                {a.needsReauth ? <span className="chip warn">Sign in again</span> : <span className="chip ok">Signed in</span>}
                {a.id === accounts.activeId ? (
                  <span className="chip accent">Active</span>
                ) : (
                  <button className="btn sm" onClick={() => run(async () => (await api.setActiveAccount(a.id), await refreshAccounts()))}>
                    Use
                  </button>
                )}
                <button className="icon-btn" title="Refresh profile" onClick={() => run(() => api.refreshAccount(a.id), 'Profile refreshed')}>
                  <RefreshCw size={14} />
                </button>
                <button
                  className="icon-btn"
                  title="Remove"
                  onClick={() => openModal(<Confirm title={`Remove ${a.name}?`} body="Its stored sign-in is deleted from this PC." confirmLabel="Remove" danger onConfirm={() => run(() => api.removeAccount(a.id))} />)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="hint" style={{ marginTop: 10 }}>
          Sign-ins are stored encrypted with Windows data protection on this PC. Passwords are never seen or stored: you sign in on Microsoft's own page.
        </div>
      </div>
      <Row t="Remembered Microsoft accounts" d={'The sign-in window remembers Microsoft accounts you used, so it can show "Choose an account". This forgets them (your Minecraft accounts above stay signed in).'}>
        <button className="btn" onClick={() => run(() => api.forgetMicrosoftAccounts(), 'Forgotten')}>
          Forget
        </button>
      </Row>
      <button className="btn ghost sm" style={{ margin: '12px 0' }} onClick={() => setAdvanced((a) => !a)}>
        {advanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Advanced
      </button>
      {advanced && (
        <>
          <Row t="Use the online service" d="Needed for friends, chat, join codes and the Vanta logo in the tab list. A running game follows after a restart.">
            <Toggle on={s.online} onChange={(v) => run(() => saveSettings({ online: v }))} />
          </Row>
          <Row t="Delete my online data" d="Your name, friends, requests and chats on the online service, for the active account.">
            <button
              className="btn"
              disabled={!active}
              onClick={() =>
                openModal(
                  <Confirm
                    title={`Delete ${active?.name}'s online data?`}
                    body="Your friends, requests and chats are deleted for good, for your friends too. The online service is switched off afterwards. Your Minecraft account, worlds and instances stay."
                    confirmLabel="Delete"
                    danger
                    onConfirm={() => run(() => api.deleteOnlineData(), 'Online data deleted')}
                  />
                )
              }
            >
              Delete
            </button>
          </Row>
          <Row t="Online service address" d="Only for people who run their own Vanta online service.">
            <div className="row" style={{ gap: 8 }}>
              <input className="input" style={{ width: 240 }} placeholder="Built-in address" value={svc} onChange={(e) => setSvc(e.target.value.trim())} spellCheck={false} />
              <button
                className="btn"
                disabled={svc === (s.serviceUrl ?? '') || (!!svc && !/^https?:\/\/[^\s]+$/.test(svc))}
                onClick={() => run(async () => (await saveSettings({ serviceUrl: svc || undefined }), await api.socialReconnect()), 'Saved')}
              >
                Save
              </button>
            </div>
          </Row>
          <div className="setting" style={{ display: 'block' }}>
            <div className="t">Azure app client ID</div>
            <div className="d" style={{ marginBottom: 8 }}>
              {info?.msaConfigured ? 'Configured. ' : 'Not configured yet. '}
              Microsoft sign-in needs the public client ID of an Azure app registration that Mojang has approved for the Minecraft API (see docs/SETUP.md). It is not a secret.
            </div>
            <div className="row">
              <input className="input mono" placeholder="00000000-0000-0000-0000-000000000000" value={cid} onChange={(e) => setCid(e.target.value)} />
              <button
                className="btn primary"
                onClick={async () => {
                  await saveSettings({ msaClientId: cid.trim() || undefined })
                  location.reload()
                }}
              >
                Save
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}

function Storage() {
  const { info, run, notify } = useStore()
  return (
    <>
      <Row t="Data folder" d={<span className="mono selectable">{info?.dataDir}</span>}>
        <button className="btn" onClick={() => run(() => api.openFolder('data'))}>
          <FolderOpen size={14} /> Open
        </button>
      </Row>
      <Row t="Move data folder" d="Copies instances, game files and settings to another folder or drive, then restarts Vanta. The old folder is kept until you delete it.">
        <button
          className="btn"
          onClick={async () => {
            const dir = await api.pickFolder()
            if (dir) await run(() => api.moveDataDir(dir))
          }}
        >
          Move…
        </button>
      </Row>
      <Row t="Cache" d="Screenshot thumbnails, temporary downloads and installer leftovers. Safe to clear.">
        <button className="btn" onClick={async () => {
          const r = await run(() => api.clearCache())
          if (r) notify('success', `Freed ${r.freedMb} MB`)
        }}>
          Clear cache
        </button>
      </Row>
      <Row t="Logs" d="The launcher log (tokens are always redacted).">
        <button className="btn" onClick={() => run(() => api.openFolder('logs'))}>
          <FolderOpen size={14} /> Open logs
        </button>
      </Row>
    </>
  )
}

function Interface({ s }: { s: S }) {
  const { saveSettings } = useStore()
  return (
    <>
      <div className="theme-pick">
        <div className="label">Theme</div>
        <div className="theme-grid">
          {THEMES.filter((t) => !('seasonal' in t) || christmasSeason() || s.theme === t.id).map((t) => (
            <button key={t.id} className={cls('theme-card', s.theme === t.id && 'on')} onClick={() => saveSettings({ theme: t.id })} title={t.name}>
              <span className="theme-prev" style={{ background: t.bg, borderColor: 'rgba(255,255,255,0.08)' }}>
                <i style={{ background: t.panel, borderColor: 'rgba(255,255,255,0.08)' }} />
                <i style={{ background: t.panel, borderColor: 'rgba(255,255,255,0.08)' }} />
                <b style={{ background: s.accent }} />
              </span>
              <span className="theme-name">{t.name}</span>
              {'seasonal' in t && <span className="theme-season">until 12 Jan</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="theme-pick">
        <div className="label">Accent colour</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {ACCENTS.map((c) => (
            <div key={c} className={cls('swatch', s.accent === c && 'on')} style={{ background: c }} onClick={() => saveSettings({ accent: c })} />
          ))}
          <input type="color" value={s.accent} onChange={(e) => saveSettings({ accent: e.target.value })} style={{ width: 28, height: 26, background: 'none', border: 0, cursor: 'pointer' }} title="Custom colour" />
        </div>
      </div>
      <div className="theme-pick">
        <div className="label">Button colour</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={cls('chip-btn', !s.buttonColor && 'on')} onClick={() => saveSettings({ buttonColor: '' })}>
            Same as accent
          </button>
          {ACCENTS.map((c) => (
            <div key={c} className={cls('swatch', s.buttonColor === c && 'on')} style={{ background: c }} onClick={() => saveSettings({ buttonColor: c })} />
          ))}
          <input type="color" value={s.buttonColor || s.accent} onChange={(e) => saveSettings({ buttonColor: e.target.value })} style={{ width: 28, height: 26, background: 'none', border: 0, cursor: 'pointer' }} title="Custom colour" />
        </div>
      </div>
      <div className="theme-pick">
        <div className="label">Card &amp; button colour</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={cls('chip-btn', !s.buttonBg && 'on')} onClick={() => saveSettings({ buttonBg: '' })}>
            Theme shade
          </button>
          {BUTTON_BGS.map((c) => (
            <div key={c} className={cls('swatch', s.buttonBg === c && 'on')} style={{ background: c }} onClick={() => saveSettings({ buttonBg: c })} />
          ))}
          <input type="color" value={s.buttonBg || '#1d1d23'} onChange={(e) => saveSettings({ buttonBg: e.target.value })} style={{ width: 28, height: 26, background: 'none', border: 0, cursor: 'pointer' }} title="Custom colour" />
        </div>
      </div>
      <div className="theme-pick">
        <div className="label">Sidebar &amp; top bar colour</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={cls('chip-btn', !s.frameColor && 'on')} onClick={() => saveSettings({ frameColor: '' })}>
            Theme
          </button>
          {FRAME_COLOURS.map((c) => (
            <div key={c} className={cls('swatch', s.frameColor === c && 'on')} style={{ background: c }} onClick={() => saveSettings({ frameColor: c })} />
          ))}
          <input type="color" value={s.frameColor || '#0a0a0c'} onChange={(e) => saveSettings({ frameColor: e.target.value })} style={{ width: 28, height: 26, background: 'none', border: 0, cursor: 'pointer' }} title="Custom colour" />
        </div>
      </div>
      <Row t="Interface size" d="Makes everything in the launcher bigger or smaller.">
        <ScaleSlider value={s.uiScale ?? 115} onCommit={(v) => saveSettings({ uiScale: v })} />
      </Row>
      <Row t="Corners" d="How rounded buttons, cards and panels are.">
        <Seg value={s.corners ?? 'normal'} onChange={(v) => saveSettings({ corners: v })} options={[{ v: 'square', label: 'Sharp' }, { v: 'normal', label: 'Normal' }, { v: 'round', label: 'Round' }]} />
      </Row>
      <Row t="Sidebar" d="Icons with names, or icons only (names show on hover).">
        <Seg value={s.sidebarCompact ? 'icons' : 'labels'} onChange={(v) => saveSettings({ sidebarCompact: v === 'icons' })} options={[{ v: 'labels', label: 'Icons + names' }, { v: 'icons', label: 'Icons only' }]} />
      </Row>
      <Row t="Grid background" d="The faint grid behind the instance and page headers.">
        <Toggle on={s.heroGrid !== false} onChange={(v) => saveSettings({ heroGrid: v })} />
      </Row>
      <Row t="Reduce motion" d="Turns off page and dialog animations.">
        <Toggle on={s.reduceMotion} onChange={(v) => saveSettings({ reduceMotion: v })} />
      </Row>
      <Row t="HUD layouts" d="Where the in-game HUD editor saves layouts: one per instance, or one shared by all instances.">
        <Seg value={s.hudConfigScope} onChange={(v) => saveSettings({ hudConfigScope: v })} options={[{ v: 'instance', label: 'Per instance' }, { v: 'global', label: 'Shared' }]} />
      </Row>
    </>
  )
}

function About() {
  const { info } = useStore()
  return (
    <>
      <Row t="Vanta Client" d={`Version ${info?.version} · Electron ${info?.electron} · ${info?.platform} ${info?.arch}`}>
        <span className="chip accent">v{info?.version}</span>
      </Row>
      <Row t="Privacy" d="No analytics. Vanta talks to Microsoft, Xbox and Mojang (sign-in, game files, skins), Modrinth (search, downloads), the servers in your list, and the Vanta online service (your name, friends, chat and join codes). Your sign-ins stay on this PC.">
        <Shield size={18} className="muted" />
      </Row>
      <Row t="Not affiliated" d="Vanta Client is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft.">
        <span />
      </Row>
      <Row t="Modrinth" d="Mods and modpacks come from Modrinth's public API.">
        <button className="btn ghost sm" onClick={() => api.openExternal('https://modrinth.com')}>
          <ExternalLink size={13} /> modrinth.com
        </button>
      </Row>
    </>
  )
}
