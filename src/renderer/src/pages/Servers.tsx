import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, Copy, File, FileDown, Folder, FolderOpen, Globe, Plus, Play, RotateCw, Server, Square, Trash2, Users } from 'lucide-react'
import type { HostedFile, HostedServer, HostedState, P2PState, ServerSoftware } from '@shared/types'
import { api, on } from '../lib/api'
import { useStore } from '../lib/store'
import { useKept } from '../lib/kept'
import { useFileDrop } from '../lib/drop'
import { cls } from '../lib/format'
import { Confirm, Empty, Modal, Notice, Seg, Slider, Toggle } from '../components/ui'

const SOFTWARE: { v: ServerSoftware; label: string; hint: string }[] = [
  { v: 'paper', label: 'Paper', hint: 'Fast, supports plugins. Best for most servers.' },
  { v: 'fabric', label: 'Fabric', hint: 'For Fabric server mods.' },
  { v: 'vanilla', label: 'Vanilla', hint: "Mojang's own server, no changes." }
]

const STATUS: Record<HostedState['status'], { text: string; kind: string }> = {
  stopped: { text: 'Offline', kind: '' },
  installing: { text: 'Installing', kind: 'warn' },
  starting: { text: 'Starting', kind: 'warn' },
  running: { text: 'Online', kind: 'ok' },
  stopping: { text: 'Stopping', kind: 'warn' },
  crashed: { text: 'Stopped with an error', kind: 'bad' }
}

function useP2P(): P2PState | undefined {
  const [s, set] = useKept<P2PState | undefined>('p2p', undefined)
  useEffect(() => {
    void api.p2pState().then(set)
    return on<P2PState>('p2p', set)
  }, [])
  return s
}

/** playit.gg: link the account once, then a public address whenever the server runs. */
function PlayitBlock({ server, st, running, copy }: { server: HostedServer; st: HostedState; running: boolean; copy: (t: string) => void }) {
  const { run } = useStore()
  const pl = st.playit
  const link = () => run(() => api.playitLink(server.id), 'playit.gg linked')
  if (!server.playit) return <div className="hint">Gives your server an address anyone can join, with no router setup. Uses playit.gg (free).</div>
  if (pl?.state === 'needs-link')
    return (
      <div className="fix-box">
        <b>Link a free playit.gg account (one time)</b>
        <div className="hint" style={{ marginTop: 4 }}>
          playit.gg carries your server's traffic so anyone can join. Your browser opens: sign in or make a free account, then press Approve.
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm primary" onClick={link}>
            Link playit.gg
          </button>
        </div>
      </div>
    )
  if (pl?.state === 'linking')
    return (
      <div className="fix-box">
        <div className="row" style={{ gap: 8 }}>
          <span className="spinner" /> <b>Waiting for you to press Approve on playit.gg…</b>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          {pl.linkUrl && (
            <button className="btn sm" onClick={() => void api.openExternal(pl.linkUrl!)}>
              Open the page again
            </button>
          )}
        </div>
      </div>
    )
  if (!running) return <div className="hint">{pl?.message ?? 'You get the address when the server is running.'}</div>
  if (pl?.state === 'online' && pl.address)
    return (
      <>
        <AddressRow value={pl.address} onCopy={copy} />
        <div className="hint">Anyone adds it in Multiplayer → Add Server. Through playit.gg.</div>
      </>
    )
  if (pl?.state === 'failed')
    return (
      <div className="fix-box">
        <b>{pl.message}</b>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm primary" onClick={() => run(() => api.hostPlayit(server.id, true))}>
            Try again
          </button>
        </div>
      </div>
    )
  return (
    <div className="hint row" style={{ gap: 8 }}>
      <span className="spinner" /> {pl?.message ?? 'Connecting to playit.gg…'}
    </div>
  )
}

function JoinBox() {
  const { instances, selected, run, notify } = useStore()
  const selectedId = selected?.id
  const p2p = useP2P()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<{ name: string; version: string; host: string }>()
  const [inst, setInst] = useState<string>()
  const [busy, setBusy] = useState(false)
  const java = instances.filter((i) => i.loader !== undefined)
  const match = found ? java.filter((i) => i.mcVersion === found.version) : []
  useEffect(() => {
    if (found) setInst(match.find((i) => i.id === selectedId)?.id ?? match[0]?.id ?? '')
  }, [found])
  const look = async (code: string) => {
    setBusy(true)
    try {
      setFound(await api.p2pLookup(code))
    } catch (e) {
      setFound(undefined)
      notify('error', 'Join code not found', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card join-box">
      <div className="row" style={{ gap: 10 }}>
        <div className="grow">
          <b>Join with a code</b>
          <div className="hint">A friend hosting with Vanta gives you a code. Works from any network.</div>
        </div>
        <input
          className="input join-input"
          placeholder="CODE"
          value={code}
          maxLength={8}
          onChange={(e) => {
            const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
            setCode(next)
            setFound(undefined)
            if (next.length === 6 && next !== code) void look(next) // a whole code: no need to press Find
          }}
          onKeyDown={(e) => e.key === 'Enter' && code.length >= 6 && !busy && !found && void look(code)}
        />
        <button className="btn" disabled={code.length < 6 || busy} onClick={() => void look(code)}>
          {busy && !found ? <span className="spinner" /> : null} Find
        </button>
      </div>
      {found && (
        <div className="row join-found">
          <Server size={16} className="muted" />
          <span className="grow">
            <b>{found.name}</b> <span className="muted">by {found.host} · Minecraft {found.version}</span>
          </span>
          <select className="select" style={{ width: 220 }} value={inst} onChange={(e) => setInst(e.target.value)}>
            {match.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.mcVersion})
              </option>
            ))}
            {match.length === 0 && <option value="">New instance ({found.version})</option>}
          </select>
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await run(() => api.p2pJoin(code, inst || undefined), 'The server answers. Minecraft takes you in…')
              setBusy(false)
            }}
          >
            {busy ? <span className="spinner" /> : <Play size={14} fill="currentColor" />} Join
          </button>
        </div>
      )}
      {p2p?.joined && (
        <div className="row join-found">
          <span className={cls('dot', p2p.joined.state === 'connected' && 'on')} />
          <span className="grow">
            {p2p.joined.state === 'connected' ? 'Connection open to' : 'Connecting to'} <b>{p2p.joined.code}</b>
            {p2p.joined.state === 'connected' && <span className="hint"> · in Minecraft: {p2p.joined.address}</span>}
          </span>
          <button className="btn sm" onClick={() => run(() => api.p2pLeave())}>
            Disconnect
          </button>
        </div>
      )}
    </div>
  )
}

export function Servers() {
  const { openModal } = useStore()
  const [servers, setServers] = useKept<HostedServer[] | undefined>('hosted.servers', undefined)
  const [states, setStates] = useKept<Record<string, HostedState>>('hosted.states', {})
  const [sel, setSel] = useKept<string | undefined>('hosted.sel', undefined)

  const reload = useCallback(async () => {
    const r = await api.hostList()
    setServers(r.servers)
    setStates(Object.fromEntries(r.states.map((s) => [s.id, s])))
    setSel((cur) => (cur && r.servers.some((s) => s.id === cur) ? cur : r.servers[0]?.id))
  }, [])
  useEffect(() => {
    void reload()
    return on<HostedState>('hosted', (s) => setStates((m) => ({ ...m, [s.id]: s })))
  }, [reload])

  const server = servers?.find((s) => s.id === sel)
  const { notify } = useStore()
  const kind = server?.software === 'fabric' ? 'mods' : 'plugins'
  const drop = useFileDrop(!!server, async (paths) => {
    if (!server) return
    try {
      const r = await api.hostAddFiles(server.id, paths)
      if (r.added.length)
        notify('success', r.added.length === 1 ? `${r.added[0].name} added` : `${r.added.map((a) => a.name).join(', ')} added`, r.restart ? 'Restart the server to load it.' : `In the ${kind} folder of ${server.name}`)
      for (const f of r.failed.slice(0, 4)) notify('error', `${f.file} was not added`, f.why[0].toUpperCase() + f.why.slice(1) + '.')
      if (r.failed.length > 4) notify('error', `${r.failed.length - 4} more files were not added`)
    } catch (err) {
      notify('error', 'Could not add the files', (err as Error).message)
    }
  })

  return (
    <div className="drop-area" {...drop.on}>
    {drop.over && server && (
      <div className="drop-cover">
        <div>
          <FileDown size={34} />
          <b>Drop to add to {server.name}</b>
          <span>{server.software === 'vanilla' ? 'A Vanilla server has no plugins or mods' : server.software === 'fabric' ? 'Fabric mods (.jar) go into its mods folder' : 'Plugins (.jar) go into its plugins folder'}</span>
        </div>
      </div>
    )}
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Servers</h1>
          <div className="sub">Host a Minecraft server on this PC and play with your friends.</div>
        </div>
        <button className="btn primary" onClick={() => openModal(<CreateServer onDone={(id) => (setSel(id), void reload())} />)}>
          <Plus size={15} /> New server
        </button>
      </div>
      <JoinBox />
      {servers === undefined ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : servers.length === 0 ? (
        <Empty
          icon={<Server size={22} />}
          title="No servers yet"
          action={
            <button className="btn primary" onClick={() => openModal(<CreateServer onDone={(id) => (setSel(id), void reload())} />)}>
              <Plus size={15} /> Create a server
            </button>
          }
        >
          Vanta downloads the official server, runs it here, and can open it to friends on other networks.
        </Empty>
      ) : (
        <>
          {servers.length > 1 && (
            <div className="cat-chips" style={{ marginTop: 0 }}>
              {servers.map((s) => (
                <button key={s.id} className={cls('cat-chip', s.id === sel && 'on')} onClick={() => setSel(s.id)} style={{ textTransform: 'none' }}>
                  <span className={cls('dot', states[s.id]?.status === 'running' && 'on')} /> {s.name}
                </button>
              ))}
            </div>
          )}
          {server && <Dashboard key={server.id} server={server} st={states[server.id] ?? { id: server.id, status: 'stopped', players: [], share: { state: 'off' } }} reload={reload} />}
        </>
      )}
    </div>
    </div>
  )
}

function Dashboard({ server, st, reload }: { server: HostedServer; st: HostedState; reload: () => Promise<void> }) {
  const { run, notify, openModal } = useStore()
  const [tab, setTab] = useState<'console' | 'settings' | 'files'>('console')
  const live = st.status === 'running' || st.status === 'starting' || st.status === 'installing'
  const busy = st.status === 'installing' || st.status === 'starting' || st.status === 'stopping'
  const status = STATUS[st.status]
  const copy = (t: string) => {
    void navigator.clipboard.writeText(t)
    notify('success', 'Address copied', t)
  }
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card host-head">
        <div className="mod-icon" style={{ width: 52, height: 52, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
          <Server size={24} />
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}>
            <h2 style={{ margin: 0 }} className="ellipsis">
              {server.name}
            </h2>
            <span className={cls('chip', status.kind)}>{st.stage ?? status.text}</span>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>
            {SOFTWARE.find((s) => s.v === server.software)?.label} {server.mcVersion} · {(server.memoryMb / 1024).toFixed(1)} GB RAM · port {server.port}
          </div>
        </div>
        <div className="host-acts">
        {(st.status === 'running' || st.status === 'stopping') && (
          <button className="btn host-restart" title="Saves the world, stops the server and starts it again" disabled={st.status === 'stopping'} onClick={() => run(() => api.hostRestart(server.id))}>
            <RotateCw size={15} /> Restart
          </button>
        )}
        {live || st.status === 'stopping' ? (
          <button className="play-btn stop small" disabled={st.status === 'stopping' || st.status === 'installing'} onClick={() => run(() => api.hostStop(server.id))}>
            {busy ? <span className="spinner" /> : <Square size={15} fill="currentColor" />} {st.status === 'stopping' ? 'STOPPING…' : 'STOP'}
          </button>
        ) : (
          <button className="play-btn small" onClick={() => run(() => api.hostStart(server.id))}>
            <Play size={15} fill="currentColor" /> START
          </button>
        )}
        <button
          className="icon-btn host-del"
          title={live || st.status === 'stopping' ? 'Stop the server before deleting it' : 'Delete this server'}
          disabled={live || st.status === 'stopping'}
          onClick={() =>
            openModal(
              <Confirm
                title={`Delete ${server.name}?`}
                body="The server, its world and its files are deleted from this PC. This can't be undone."
                confirmLabel="Delete server"
                danger
                onConfirm={() => run(async () => (await api.hostDelete(server.id), await reload()), 'Server deleted')}
              />
            )
          }
        >
          <Trash2 size={17} />
        </button>
        </div>
      </div>
      {st.error && <Notice kind="bad">{st.error}</Notice>}

      <div className="host-grid">
        <InviteCard server={server} st={st} reload={reload} copy={copy} />
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <Users size={16} className="muted" />
            <h3 className="grow" style={{ margin: 0 }}>
              Players
            </h3>
            <span className="faint">{st.players.length} online</span>
          </div>
          {st.players.length === 0 ? (
            <div className="hint">{st.status === 'running' ? 'Nobody is online yet.' : 'Start the server to see who joins.'}</div>
          ) : (
            <div className="col" style={{ gap: 6 }}>
              {st.players.map((p) => (
                <div key={p} className="row" style={{ gap: 8 }}>
                  <span className="player-initial">{p[0]?.toUpperCase()}</span>
                  <span className="grow">{p}</span>
                  <button className="btn ghost sm" disabled={st.status !== 'running'} onClick={() => run(() => api.hostCommand(server.id, `op ${p}`), `${p} is now an operator`)}>
                    Make op
                  </button>
                  <button className="btn ghost sm" disabled={st.status !== 'running'} onClick={() => run(() => api.hostCommand(server.id, `kick ${p}`))}>
                    Kick
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 0 }}>
        <button className={cls(tab === 'console' && 'on')} onClick={() => setTab('console')}>
          Console
        </button>
        <button className={cls(tab === 'settings' && 'on')} onClick={() => setTab('settings')}>
          Settings
        </button>
        <button className={cls(tab === 'files' && 'on')} onClick={() => setTab('files')}>
          Files
        </button>
      </div>
      {tab === 'console' && <ServerConsole id={server.id} running={st.status === 'running' || st.status === 'starting'} />}
      {tab === 'settings' && <ServerSettings server={server} running={live || st.status === 'stopping'} reload={reload} />}
      {tab === 'files' && <ServerFiles id={server.id} running={live} />}
    </div>
  )
}

function InviteCard({ server, st, reload, copy }: { server: HostedServer; st: HostedState; reload: () => Promise<void>; copy: (t: string) => void }) {
  const { run } = useStore()
  const p2p = useP2P()
  const [routerOpen, setRouter] = useState(server.share)
  const running = st.status === 'running'
  const sh = st.share
  const tryAgain = () => run(async () => (await api.hostShare(server.id, true), await reload()))
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <Globe size={16} className="muted" />
        <h3 className="grow" style={{ margin: 0 }}>
          Invite friends
        </h3>
      </div>
      <div className="invite-step">
        <span className="invite-n">1</span>
        <div className="grow">
          <div className="invite-t">Friends on your Wi-Fi</div>
          {st.lanAddress ? <AddressRow value={st.lanAddress} onCopy={copy} /> : <div className="hint">You get an address when the server is running.</div>}
        </div>
      </div>
      <div className="invite-step">
        <span className="invite-n">2</span>
        <div className="grow">
          <div className="row" style={{ gap: 10 }}>
            <div className="invite-t grow">Anyone with Vanta, anywhere</div>
            <Toggle on={server.joinCode !== false} onChange={(v) => run(async () => (await api.hostJoinCode(server.id, v), await reload()))} />
          </div>
          {server.joinCode === false ? (
            <div className="hint">Turn on to get a join code. No router setup needed.</div>
          ) : !running ? (
            <div className="hint">You get a join code when the server is running.</div>
          ) : st.codeError ? (
            <div className="fix-box">
              <b>{st.codeError}</b>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary" onClick={() => run(() => api.hostJoinCode(server.id, true))}>
                  Try again
                </button>
              </div>
            </div>
          ) : p2p?.hosting ? (
            <>
              <div className="addr-row">
                <span className="addr-text join-code">{p2p.hosting.code}</span>
                <button className="icon-btn" title="Copy" onClick={() => copy(p2p.hosting!.code)}>
                  <Copy size={14} />
                </button>
              </div>
              <div className="hint">They press Join with code on Vanta's Servers page. {p2p.players > 0 ? `${p2p.players} connected this way.` : ''}</div>
            </>
          ) : (
            <div className="hint row" style={{ gap: 8 }}>
              <span className="spinner" /> Getting a code…
            </div>
          )}
        </div>
      </div>
      <div className="invite-step">
        <span className="invite-n">3</span>
        <div className="grow">
          <div className="row" style={{ gap: 10 }}>
            <div className="invite-t grow">Anyone, like a normal server</div>
            <Toggle on={!!server.playit} onChange={(v) => run(async () => (await api.hostPlayit(server.id, v), await reload()))} />
          </div>
          <PlayitBlock server={server} st={st} running={running} copy={copy} />
          <button className="link-btn" style={{ marginTop: 10 }} onClick={() => setRouter((x) => !x)}>
            {routerOpen ? 'Hide router option' : 'Or use your router instead'}
          </button>
          {routerOpen && (
          <div className="router-alt">
          <div className="row" style={{ gap: 10 }}>
            <div className="grow">Open a port on your router</div>
            <Toggle on={server.share} onChange={(v) => run(async () => (await api.hostShare(server.id, v), await reload()))} />
          </div>
          {!server.share ? (
            <div className="hint">Gives your own internet address. Needs UPnP on your router, or a port forward.</div>
          ) : !running ? (
            <div className="hint">Opens when the server is running.</div>
          ) : sh.state === 'opening' ? (
            <div className="hint row" style={{ gap: 8 }}>
              <span className="spinner" /> Opening…
            </div>
          ) : sh.state === 'open' && sh.reachable !== false ? (
            <>
              <AddressRow value={st.publicAddress ?? ''} onCopy={copy} disabled={!st.publicAddress} />
              <div className="hint">They add it in Multiplayer → Add Server.</div>
            </>
          ) : sh.fix === 'router' ? (
            <div className="fix-box">
              <b>{sh.message}</b>
              <ol>
                <li>Open your router's settings and sign in (the password is usually on a sticker on the router).</li>
                <li>
                  Find <b>UPnP</b> (often under Advanced or Network) and switch it <b>on</b>.
                </li>
                <li>Come back and press Try again.</li>
              </ol>
              <div className="row" style={{ gap: 8 }}>
                {sh.routerUrl && (
                  <button className="btn sm" onClick={() => void api.openExternal(sh.routerUrl!)}>
                    Open router settings
                  </button>
                )}
                <button className="btn sm primary" onClick={tryAgain}>
                  Try again
                </button>
              </div>
              <div className="hint" style={{ marginTop: 8 }}>
                Or forward TCP port {server.port} to {st.lanAddress?.split(':')[0] ?? 'this PC'} in the router yourself.
              </div>
            </div>
          ) : sh.fix === 'firewall' ? (
            <div className="fix-box">
              <b>{sh.message}</b>
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <button className="btn sm" onClick={() => run(() => api.hostAllowFirewall(server.id), 'Allowed in Windows Firewall')}>
                  Allow in Windows Firewall
                </button>
                <button className="btn sm primary" onClick={tryAgain}>
                  Try again
                </button>
              </div>
            </div>
          ) : sh.state === 'failed' ? (
            <div className="fix-box">
              <b>{sh.message}</b>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary" onClick={tryAgain}>
                  Try again
                </button>
              </div>
            </div>
          ) : null}
          </div>
          )}
        </div>
      </div>
      <button className="link-btn" onClick={() => run(() => api.hostAllowFirewall(server.id), 'Allowed in Windows Firewall')}>
        Friends can't connect? Allow the server in Windows Firewall
      </button>
    </div>
  )
}

function AddressRow({ value, onCopy, disabled }: { value: string; onCopy: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="addr-row">
      <span className={cls('addr-text', disabled && 'faint')}>{value}</span>
      <button className="icon-btn" disabled={disabled} title="Copy" onClick={() => onCopy(value)}>
        <Copy size={14} />
      </button>
    </div>
  )
}

function ServerConsole({ id, running }: { id: string; running: boolean }) {
  const [lines, setLines] = useState<string[]>([])
  const [cmd, setCmd] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const { run } = useStore()
  useEffect(() => {
    void api.hostConsole(id).then(setLines)
    return on<{ id: string; line: string }>('hostedConsole', (e) => {
      if (e.id === id) setLines((l) => (l.length > 1500 ? [...l.slice(-1400), e.line] : [...l, e.line]))
    })
  }, [id])
  useEffect(() => {
    const el = box.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight
  }, [lines])
  const send = () => {
    if (!cmd.trim()) return
    void run(() => api.hostCommand(id, cmd))
    setCmd('')
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="console" ref={box} style={{ height: 320 }}>
        {lines.length === 0 ? (
          <span className="faint">The server's output shows here once it starts.</span>
        ) : (
          lines.map((l, i) => (
            <div key={i} className={/WARN|ERROR|Exception/.test(l) ? 'err' : l.startsWith('[Vanta]') || l.startsWith('> ') ? 'vanta' : 'out'}>
              {l}
            </div>
          ))
        )}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <input
          className="input grow"
          placeholder={running ? 'Type a command, e.g. op YourName, time set day, whitelist add Friend' : 'Start the server to send commands'}
          disabled={!running}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button className="btn" disabled={!running || !cmd.trim()} onClick={send}>
          Send
        </button>
      </div>
    </div>
  )
}

const PROPS: { key: string; label: string; kind: 'text' | 'bool' | 'num' | 'select'; options?: string[]; hint?: string }[] = [
  { key: 'motd', label: 'Message in the server list', kind: 'text' },
  { key: 'max-players', label: 'Max players', kind: 'num' },
  { key: 'gamemode', label: 'Game mode', kind: 'select', options: ['survival', 'creative', 'adventure', 'spectator'] },
  { key: 'difficulty', label: 'Difficulty', kind: 'select', options: ['peaceful', 'easy', 'normal', 'hard'] },
  { key: 'pvp', label: 'PvP', kind: 'bool' },
  { key: 'hardcore', label: 'Hardcore', kind: 'bool' },
  { key: 'white-list', label: 'Whitelist (only listed players can join)', kind: 'bool', hint: 'Add players with "whitelist add Name" in the console.' },
  { key: 'allow-flight', label: 'Allow flight', kind: 'bool' },
  { key: 'view-distance', label: 'View distance (chunks)', kind: 'num' },
  { key: 'simulation-distance', label: 'Simulation distance (chunks)', kind: 'num' },
  { key: 'spawn-protection', label: 'Spawn protection (blocks)', kind: 'num' },
  { key: 'level-seed', label: 'World seed (new worlds only)', kind: 'text' }
]

function ServerSettings({ server, running, reload }: { server: HostedServer; running: boolean; reload: () => Promise<void> }) {
  const { run, openModal } = useStore()
  const [props, setProps] = useState<Record<string, string>>()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [mem, setMem] = useState(server.memoryMb)
  const [port, setPort] = useState(String(server.port))
  const [name, setName] = useState(server.name)
  useEffect(() => {
    void api.hostProperties(server.id).then(setProps)
  }, [server.id])
  const val = (k: string) => draft[k] ?? props?.[k] ?? ''
  const dirty = Object.keys(draft).length > 0 || mem !== server.memoryMb || port !== String(server.port) || name !== server.name
  const save = () =>
    run(async () => {
      if (Object.keys(draft).length) await api.hostSetProperties(server.id, draft)
      if (mem !== server.memoryMb || port !== String(server.port) || name !== server.name) await api.hostUpdate(server.id, { memoryMb: mem, port: Number(port), name })
      setProps(await api.hostProperties(server.id))
      setDraft({})
      await reload()
    }, running ? 'Saved. Restart the server to apply.' : 'Saved')
  if (!props) return <div className="skeleton" style={{ height: 240 }} />
  return (
    <div className="card col" style={{ gap: 0 }}>
      <div className="set-row">
        <span>Name</span>
        <input className="input" style={{ width: 240 }} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="set-row">
        <span>
          Memory <b>{(mem / 1024).toFixed(1)} GB</b>
        </span>
        <div style={{ width: 240 }}>
          <Slider value={mem} min={1024} max={16384} step={512} onChange={setMem} />
        </div>
      </div>
      <div className="set-row">
        <span>Port</span>
        <input className="input" style={{ width: 120 }} value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} />
      </div>
      {PROPS.map((p) => (
        <div className="set-row" key={p.key}>
          <span>
            {p.label}
            {p.hint && <div className="hint">{p.hint}</div>}
          </span>
          {p.kind === 'bool' ? (
            <Toggle on={val(p.key) === 'true'} onChange={(v) => setDraft((d) => ({ ...d, [p.key]: String(v) }))} />
          ) : p.kind === 'select' ? (
            <select className="select" style={{ width: 160 }} value={val(p.key)} onChange={(e) => setDraft((d) => ({ ...d, [p.key]: e.target.value }))}>
              {p.options!.map((o) => (
                <option key={o} value={o}>
                  {o[0].toUpperCase() + o.slice(1)}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input"
              style={{ width: p.kind === 'num' ? 120 : 240 }}
              value={val(p.key)}
              onChange={(e) => setDraft((d) => ({ ...d, [p.key]: p.kind === 'num' ? e.target.value.replace(/[^\d]/g, '') : e.target.value }))}
            />
          )}
        </div>
      ))}
      <div className="row" style={{ marginTop: 14, gap: 8 }}>
        <button
          className="btn ghost danger"
          disabled={running}
          title={running ? 'Stop the server first' : undefined}
          onClick={() =>
            openModal(
              <Confirm
                title={`Delete ${server.name}?`}
                body="The server and its world are deleted from this PC. This can't be undone."
                confirmLabel="Delete server"
                danger
                onConfirm={() => run(async () => (await api.hostDelete(server.id), await reload()), 'Server deleted')}
              />
            )
          }
        >
          <Trash2 size={14} /> Delete server
        </button>
        <span className="grow" />
        <button className="btn primary" disabled={!dirty} onClick={save}>
          <Check size={15} /> Save
        </button>
      </div>
    </div>
  )
}

function ServerFiles({ id, running }: { id: string; running: boolean }) {
  const { run, openModal } = useStore()
  const [path, setPath] = useState<string[]>([])
  const [list, setList] = useState<HostedFile[]>()
  const rel = path.join('/')
  const load = useCallback(() => api.hostFiles(id, rel).then(setList).catch(() => setList([])), [id, rel])
  useEffect(() => {
    setList(undefined)
    void load()
  }, [load])
  const open = (f: HostedFile) => {
    const p = rel ? `${rel}/${f.name}` : f.name
    if (f.dir) return setPath([...path, f.name])
    openModal(<EditFile id={id} rel={p} />)
  }
  const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`)
  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="row files-bar">
        <button className="crumb" onClick={() => setPath([])}>
          Server
        </button>
        {path.map((p, i) => (
          <span key={i} className="row" style={{ gap: 2 }}>
            <ChevronRight size={13} className="faint" />
            <button className="crumb" onClick={() => setPath(path.slice(0, i + 1))}>
              {p}
            </button>
          </span>
        ))}
        <span className="grow" />
        <button className="btn sm" onClick={() => run(() => api.hostOpenFolder(id, rel))}>
          <FolderOpen size={14} /> Open folder
        </button>
      </div>
      {list === undefined ? (
        <div className="skeleton" style={{ height: 160, margin: 12 }} />
      ) : list.length === 0 ? (
        <div className="hint" style={{ padding: 16 }}>
          Empty. Files appear after the server's first start.
        </div>
      ) : (
        <div className="file-list">
          {list.map((f) => (
            <div key={f.name} className="file-row" onClick={() => open(f)}>
              {f.dir ? <Folder size={15} className="accent-ink" /> : <File size={15} className="muted" />}
              <span className="grow ellipsis">{f.name}</span>
              <span className="faint">{f.dir ? '' : size(f.size)}</span>
              <button
                className="icon-btn"
                title={running ? 'Stop the server to delete files' : 'Move to the Recycle Bin'}
                disabled={running}
                onClick={(e) => {
                  e.stopPropagation()
                  openModal(
                    <Confirm
                      title={`Delete ${f.name}?`}
                      body="It goes to the Recycle Bin, so you can restore it."
                      confirmLabel="Delete"
                      danger
                      onConfirm={() => run(async () => { await api.hostDeleteFile(id, rel ? `${rel}/${f.name}` : f.name); setTimeout(() => void load(), 400) })}
                    />
                  )
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EditFile({ id, rel }: { id: string; rel: string }) {
  const { closeModal, run } = useStore()
  const [text, setText] = useState<string>()
  const [err, setErr] = useState('')
  const readOnly = /\.log$/i.test(rel)
  useEffect(() => {
    api.hostReadFile(id, rel).then(setText).catch((e) => setErr((e as Error).message))
  }, [id, rel])
  return (
    <Modal
      title={rel}
      size="wide"
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            {readOnly || err ? 'Close' : 'Cancel'}
          </button>
          {!readOnly && !err && (
            <button className="btn primary" disabled={text === undefined} onClick={() => run(async () => (await api.hostWriteFile(id, rel, text ?? ''), closeModal()), 'File saved')}>
              Save
            </button>
          )}
        </>
      }
    >
      {err ? <Notice kind="warn">{err}</Notice> : text === undefined ? <div className="skeleton" style={{ height: 300 }} /> : <textarea className="input code-edit" readOnly={readOnly} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />}
    </Modal>
  )
}

function CreateServer({ onDone }: { onDone: (id: string) => void }) {
  const { closeModal } = useStore()
  const [name, setName] = useState('My server')
  const [software, setSoftware] = useState<ServerSoftware>('paper')
  const [versions, setVersions] = useState<string[]>()
  const [version, setVersion] = useState('')
  const [mem, setMem] = useState(4096)
  const [port, setPort] = useState('25565')
  const [eula, setEula] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let dead = false // another server type was picked before the answer came
    setVersions(undefined)
    setVersion('')
    setErr('')
    api
      .hostVersions(software)
      .then((v) => {
        if (dead) return
        setVersions(v)
        setVersion(v[0] ?? '')
      })
      .catch((e) => !dead && setErr((e as Error).message))
    return () => {
      dead = true
    }
  }, [software])
  const hint = useMemo(() => SOFTWARE.find((s) => s.v === software)?.hint, [software])
  return (
    <Modal
      title="New server"
      icon={<Server size={18} />}
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!eula || !version || busy}
            onClick={async () => {
              setBusy(true)
              try {
                const s = await api.hostCreate({ name, software, mcVersion: version, memoryMb: mem, port: Number(port), eula })
                onDone(s.id)
                closeModal()
              } catch (e) {
                setErr((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <span className="spinner" /> : <Plus size={15} />} Create server
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 14 }}>
        {err && <Notice kind="bad">{err}</Notice>}
        <div className="field">
          <label>Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Type</label>
          <Seg value={software} onChange={setSoftware} options={SOFTWARE.map((s) => ({ v: s.v, label: s.label }))} />
          <div className="hint">{hint}</div>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <div className="field grow">
            <label>Minecraft version</label>
            <select className="select" value={version} onChange={(e) => setVersion(e.target.value)} disabled={!versions}>
              {(versions ?? []).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: 120 }}>
            <label>Port</label>
            <input className="input" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} />
          </div>
        </div>
        <div className="field">
          <label>
            Memory: <b>{(mem / 1024).toFixed(1)} GB</b>
          </label>
          <Slider value={mem} min={1024} max={16384} step={512} onChange={setMem} />
          <div className="hint">2–4 GB is plenty for a few friends. Your game needs its own memory too.</div>
        </div>
        <label className={cls('check', eula && 'on')} style={{ textTransform: 'none', alignItems: 'flex-start' }} onClick={() => setEula((v) => !v)}>
          <span className="box">{eula && <Check size={11} strokeWidth={3} />}</span>
          <span>
            I agree to the{' '}
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                void api.openExternal('https://aka.ms/MinecraftEULA')
              }}
            >
              Minecraft End User License Agreement
            </a>
            , which every server must accept.
          </span>
        </label>
      </div>
    </Modal>
  )
}
