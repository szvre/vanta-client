import { useCallback, useEffect, useState } from 'react'
import { Gamepad2, Play, RefreshCw, ShoppingBag, Square, Image as ImageIcon } from 'lucide-react'
import type { BedrockAccount, BedrockGraphics, BedrockRunning, BedrockStatus } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { Modal, Notice, Slider, Toggle } from '../components/ui'

let lastStatus: BedrockStatus | undefined

export function Bedrock() {
  const { run, go, settings, saveSettings, accounts, openModal } = useStore()
  const [acc, setAcc] = useState<BedrockAccount>()
  const readAcc = useCallback(() => api.bedrockAccount().then(setAcc).catch(() => undefined), [])
  // again when you come back from the Xbox app or pick another account in Vanta
  useEffect(() => {
    void readAcc()
    window.addEventListener('focus', readAcc)
    return () => window.removeEventListener('focus', readAcc)
  }, [readAcc, accounts.activeId])
  const [st, setStRaw] = useState<BedrockStatus | undefined>(lastStatus)
  const setSt = (v: BedrockStatus | undefined | ((s: BedrockStatus | undefined) => BedrockStatus | undefined)) =>
    setStRaw((cur) => {
      const next = typeof v === 'function' ? v(cur) : v
      lastStatus = next
      return next
    })
  const [gfx, setGfx] = useState<BedrockGraphics | null>()
  const [draft, setDraft] = useState<BedrockGraphics>({})
  const load = async () => {
    const s = await api.bedrockStatus()
    setSt(s)
    const g = await api.bedrockGraphics()
    setGfx(g)
    setDraft(g ?? {})
  }
  useEffect(() => {
    void load()
  }, [])

  // live state of the game (worked out by the launcher, which watches Bedrock's window):
  // Play -> Starting -> Stop -> Closing. A click shows its state at once; the next check confirms it.
  const [state, setState] = useState<BedrockRunning['state']>('idle')
  const check = useCallback(async () => {
    const r = await api.bedrockRunning().catch(() => undefined)
    if (r) setState(r.state)
  }, [])
  useEffect(() => {
    void check()
    const t = setInterval(() => document.visibilityState === 'visible' && void check(), 1500)
    const onShow = () => document.visibilityState === 'visible' && void check()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [check])
  const isRunning = state === 'running' || state === 'stopping'

  const start = () => {
    setState('starting')
    void run(() => api.launchBedrock(st?.edition ?? 'release')).catch(() => void check())
  }
  const play = async () => {
    const a = await api.bedrockAccount().catch(() => undefined)
    setAcc(a)
    if (a?.same === false) openModal(<OtherAccount acc={a} onPlay={start} />)
    else start()
  }

  const saved = (g: BedrockGraphics | null) => {
    setGfx(g)
    setDraft(g ?? {}) // the sliders follow, or Save would undo a preset
  }
  const set = (patch: Partial<BedrockGraphics>) => setDraft((d) => ({ ...d, ...patch }))

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Bedrock Edition</h1>
          <div className="sub">Minecraft for Windows, started through the official game. Java instances stay separate.</div>
        </div>
        <button className="btn" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <div className="hero" style={{ minHeight: 180 }}>
        <div className="grid-bg" />
        <div className="hero-top">
          <div className="mod-icon" style={{ width: 64, height: 64, borderRadius: 'calc(16px * var(--round))', background: 'linear-gradient(135deg,#3a7d2c,#1f4a18)' }}>
            <Gamepad2 size={30} color="#d8f5c8" />
          </div>
          <div className="grow">
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              {st?.installed ? <span className="chip ok">Installed {st.version}</span> : st ? <span className="chip warn">Not installed</span> : <span className="chip">Checking…</span>}
              {st?.edition === 'preview' && <span className="chip">Preview</span>}
              {isRunning && <span className="chip accent">Running</span>}
            </div>
            <h1>Minecraft for Windows</h1>
          </div>
        </div>
        <div className="hero-bottom">
          {st?.installed ? (
            state === 'starting' ? (
              <button className="play-btn stop" disabled>
                <span className="spinner" /> STARTING…
              </button>
            ) : state === 'stopping' ? (
              <button className="play-btn stop" disabled>
                <span className="spinner" /> CLOSING…
              </button>
            ) : isRunning ? (
              <button
                className="play-btn stop"
                onClick={() => {
                  setState('stopping')
                  void run(async () => {
                    await api.stopBedrock()
                    await check()
                  })
                }}
              >
                <Square size={16} fill="currentColor" /> STOP
              </button>
            ) : (
              <button
                className="play-btn"
                onClick={() => void play()}
              >
                <Play size={18} fill="currentColor" /> PLAY
              </button>
            )
          ) : !st ? (
            <button className="play-btn" disabled>
              <span className="spinner" /> CHECKING…
            </button>
          ) : (
            <button className="play-btn" onClick={() => run(() => api.openBedrockStore())}>
              <ShoppingBag size={18} /> GET IT
            </button>
          )}
          <button className="btn" onClick={() => go('screenshots')}>
            <ImageIcon size={14} /> Bedrock screenshots
          </button>
        </div>
      </div>
      {st && (
        <div style={{ marginTop: 14 }}>
          <Notice>{st.platformNote} The Wi-Fi mode setting "Any Minecraft client" also covers Bedrock.</Notice>
        </div>
      )}
      {st?.installed && acc?.gamertag && (
        <div className="card row" style={{ marginTop: 14, gap: 14 }}>
          <div className="grow">
            <b>Plays as {acc.gamertag}</b>
            <div className="hint">
              {acc.same === true
                ? `The same Microsoft account as ${acc.vantaName} in Vanta.`
                : acc.same === false
                  ? `Vanta is signed in as ${acc.vantaName}${acc.vantaGamertag ? ` (${acc.vantaGamertag} on Xbox)` : ''}. Bedrock uses the Xbox account Windows is signed in to, which only the Xbox app can change.`
                  : 'Bedrock uses the Xbox account Windows is signed in to.'}
            </div>
          </div>
          {acc.same === true ? <span className="chip ok">Same account</span> : <button className="btn" onClick={() => run(() => api.openXboxApp())}>Change in Xbox app</button>}
        </div>
      )}
      {st?.installed && settings && (
        <div className="card" style={{ marginTop: 14 }}>
          <h2 style={{ marginTop: 0 }}>Vanta for Bedrock</h2>
          <div className="set-row">
            <span>
              <b>Right Shift HUD</b>
              <div className="hint">CPS, keystrokes, ping, GPU, clock and more over the game. Press Right Shift in Bedrock to add and move them. Vanta draws it on top of the game window; nothing in Bedrock is changed. Works in windowed and borderless fullscreen.</div>
            </span>
            <Toggle on={settings.bedrockHud?.enabled ?? true} onChange={(v) => saveSettings({ bedrockHud: { modules: {}, ...(settings.bedrockHud ?? {}), enabled: v } })} />
          </div>
          <div className="set-row">
            <span>
              <b>Performance boost</b>
              <div className="hint">Runs Bedrock on your fast graphics card (from its next start) and gives it above-normal CPU priority while it runs.</div>
            </span>
            <Toggle on={settings.bedrockBoost ?? true} onChange={(v) => saveSettings({ bedrockBoost: v })} />
          </div>
        </div>
      )}
      {st?.installed && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="row" style={{ marginBottom: 6 }}>
            <h2 className="grow" style={{ margin: 0 }}>
              Graphics settings
            </h2>
            <button className="btn sm" onClick={() => run(async () => saved(await api.bedrockPreset('performance')), 'Performance preset saved')}>
              Performance
            </button>
            <button className="btn sm" onClick={() => run(async () => saved(await api.bedrockPreset('balanced')), 'Balanced preset saved')}>
              Balanced
            </button>
            <button className="btn sm" onClick={() => run(async () => saved(await api.bedrockPreset('quality')), 'Quality preset saved')}>
              Quality
            </button>
          </div>
          <div className="hint" style={{ marginBottom: 6 }}>
            These are Bedrock's own settings in its options.txt (the same ones as its video menu). Vanta only changes them while the game is closed and keeps a backup
            (options.txt.vanta-backup).
          </div>
          {gfx === null ? (
            <Notice kind="warn">No options.txt yet. Start Bedrock once, then come back.</Notice>
          ) : (
            <>
              <div className="setting">
                <div className="txt">
                  <div className="t">Render distance</div>
                  <div className="d">{draft.renderDistance ?? '?'} chunks. Lower is the biggest FPS gain.</div>
                </div>
                <div className="ctl" style={{ width: 260 }}>
                  <Slider value={draft.renderDistance ?? 16} min={4} max={96} onChange={(v) => set({ renderDistance: v })} />
                </div>
              </div>
              <div className="setting">
                <div className="txt">
                  <div className="t">VSync</div>
                  <div className="d">Off lowers input latency; on removes tearing.</div>
                </div>
                <div className="ctl">
                  <Toggle on={!!draft.vsync} onChange={(v) => set({ vsync: v })} />
                </div>
              </div>
              <div className="setting">
                <div className="txt">
                  <div className="t">Smooth lighting</div>
                </div>
                <div className="ctl">
                  <Toggle on={!!draft.smoothLighting} onChange={(v) => set({ smoothLighting: v })} />
                </div>
              </div>
              <div className="setting">
                <div className="txt">
                  <div className="t">Clouds</div>
                </div>
                <div className="ctl">
                  <Toggle on={!!draft.fancyClouds} onChange={(v) => set({ fancyClouds: v })} />
                </div>
              </div>
              <div className="setting">
                <div className="txt">
                  <div className="t">Particle distance</div>
                  <div className="d">0 near, 1 medium, 2 far</div>
                </div>
                <div className="ctl" style={{ width: 200 }}>
                  <Slider value={draft.particleRenderDistance ?? 1} min={0} max={2} onChange={(v) => set({ particleRenderDistance: v })} />
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
                <button className="btn primary" onClick={() => run(async () => saved(await api.setBedrockGraphics(draft)), 'Bedrock settings saved')}>
                  Save settings
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Before Play when Bedrock would open as someone else than the account picked in Vanta. */
function OtherAccount({ acc, onPlay }: { acc: BedrockAccount; onPlay: () => void }) {
  const { closeModal, run } = useStore()
  return (
    <Modal
      title={`Bedrock will open as ${acc.gamertag}`}
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={() => (closeModal(), onPlay())}>
            Play as {acc.gamertag}
          </button>
          <button className="btn primary" onClick={() => (closeModal(), void run(() => api.openXboxApp()))}>
            Open Xbox app
          </button>
        </>
      }
    >
      Vanta is signed in as {acc.vantaName}. To play Bedrock as {acc.vantaGamertag ?? acc.vantaName} too, click your picture in the Xbox app, sign out, and sign in with that Microsoft account. Then press Play again.
    </Modal>
  )
}
