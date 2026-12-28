import { useEffect, useRef, useState } from 'react'
import { Copy, Eye, EyeOff, LogIn, RefreshCw, Server, Trash2, Users } from 'lucide-react'
import type { Instance, ServerEntry, ServerStatus } from '@shared/types'
import { api } from '../lib/api'
import { isActive, useStore } from '../lib/store'
import { ago, cls } from '../lib/format'
import { SignIn } from '../dialogs/SignIn'
import { Confirm, useContextMenu } from './ui'

const SHOWN = 6

/** What was shown last, so the list is there at once when Home opens again. */
const lastList = new Map<string, ServerEntry[]>()
let lastStatus: Record<string, ServerStatus | 'pinging'> = {}

/** The instance's servers (its in-game list + recently joined), with live status and one-click join. */
export function Servers({ inst }: { inst: Instance }) {
  const { sessions, accounts, openModal, run, notify } = useStore()
  const menu = useContextMenu()
  const [withHidden, setWithHidden] = useState(false)
  const [list, setList] = useState<ServerEntry[] | undefined>(() => lastList.get(inst.id))
  const [status, setStatus] = useState<Record<string, ServerStatus | 'pinging'>>(lastStatus)
  const asked = useRef(0)
  useEffect(() => void (lastStatus = status), [status])
  const [all, setAll] = useState(false)
  const [address, setAddress] = useState('')
  const [tick, setTick] = useState(0)
  const session = sessions[inst.id]
  const live = isActive(session)

  // reload when the game stops (it may have added or joined servers)
  useEffect(() => {
    let dead = false
    setList(lastList.get(inst.id))
    api
      .servers(inst.id)
      .then((l) => {
        lastList.set(inst.id, l)
        if (!dead) setList(l)
      })
      .catch(() => !dead && setList([]))
    return () => {
      dead = true
    }
  }, [inst.id, live, tick])

  const hidden = (list ?? []).filter((s) => s.hidden)
  const visible = [...(list ?? []).filter((s) => !s.hidden), ...(withHidden ? hidden : [])]
  const shown = visible.slice(0, all || withHidden ? 50 : SHOWN)
  const keys = shown.map((s) => s.address).join('|')
  useEffect(() => {
    let dead = false
    const again = asked.current !== tick // Refresh was pressed: show that it works
    asked.current = tick
    // ping a few at a time, like the multiplayer screen
    const queue = [...shown]
    const worker = async () => {
      for (let s = queue.shift(); s && !dead; s = queue.shift()) {
        const addr = s.address
        setStatus((m) => (m[addr] && !again ? m : { ...m, [addr]: 'pinging' }))
        const st = await api.pingServer(addr).catch((e) => ({ online: false, error: (e as Error).message }) as ServerStatus)
        if (!dead) setStatus((m) => ({ ...m, [addr]: st }))
      }
    }
    void Promise.all([worker(), worker(), worker()])
    return () => {
      dead = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, tick])

  const join = (addr: string) => {
    if (!accounts.activeId) {
      openModal(<SignIn />)
      return
    }
    void run(() => api.launch(inst.id, addr.trim()))
  }

  const change = async (work: () => Promise<void>, done: string) => {
    await run(work, done)
    const l = await api.servers(inst.id).catch(() => undefined)
    if (!l) return
    lastList.set(inst.id, l)
    setList(l)
    if (!l.some((s) => s.hidden)) setWithHidden(false)
  }
  const items = (s: ServerEntry) => [
    { label: 'Join', icon: <LogIn size={14} />, onClick: () => join(s.address), disabled: live },
    { label: 'Copy address', icon: <Copy size={14} />, onClick: () => (void navigator.clipboard.writeText(s.address), notify('success', 'Address copied', s.address)) },
    { sep: true },
    s.hidden
      ? { label: 'Show in list again', icon: <Eye size={14} />, onClick: () => void change(() => api.hideServer(inst.id, s.address, false), 'Back in the list') }
      : { label: 'Hide from list', icon: <EyeOff size={14} />, onClick: () => void change(() => api.hideServer(inst.id, s.address, true), 'Hidden from the list') },
    {
      label: 'Delete',
      icon: <Trash2 size={14} />,
      danger: true,
      disabled: live,
      onClick: () =>
        openModal(
          <Confirm
            title={`Delete ${s.name}?`}
            body={s.saved ? "It is also taken out of Minecraft's server list in this instance." : 'It comes back if you join it again.'}
            confirmLabel="Delete"
            danger
            onConfirm={() => change(() => api.deleteServer(inst.id, s.address), 'Server deleted')}
          />
        )
    }
  ]

  return (
    <div className="card servers-card">
      {menu.node}
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 className="grow" style={{ margin: 0 }}>
          Servers
        </h2>
        <button className="icon-btn" title="Refresh" onClick={() => setTick((t) => t + 1)}>
          <RefreshCw size={14} />
        </button>
      </div>
      <form
        className="row"
        style={{ gap: 8, marginBottom: 10 }}
        onSubmit={(e) => {
          e.preventDefault()
          if (address.trim()) join(address)
        }}
      >
        <input className="input grow" placeholder="Server address, e.g. play.example.net" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} />
        <button className="btn" type="submit" disabled={!address.trim() || live}>
          <LogIn size={14} /> Join
        </button>
      </form>
      {list === undefined ? (
        <div className="col" style={{ gap: 8 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ height: 50 }} />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="muted" style={{ fontSize: 12.5, padding: '14px 0' }}>
          <Server size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          No servers yet. Servers you add in Minecraft's multiplayer list, or join, show up here.
        </div>
      ) : (
        <div className="server-list">
          {shown.map((s) => {
            const st = status[s.address]
            const info = st && st !== 'pinging' ? st : undefined
            const icon = s.icon ?? info?.favicon
            return (
              <div key={s.address} className={cls('server-row', s.hidden && 'is-hidden')} onContextMenu={(e) => menu.open(e, items(s))} onDoubleClick={() => !live && join(s.address)}>
                {icon ? <img className="server-icon" src={icon} alt="" /> : <div className="server-icon blank"><Server size={22} /></div>}
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="server-name ellipsis">{s.name}</span>
                    {s.lastJoined && <span className="faint" style={{ fontSize: 11 }}>{ago(s.lastJoined)}</span>}
                  </div>
                  <div className="server-motd ellipsis">
                    {st === 'pinging' || !st ? <span className="faint">Pinging…</span> : info?.online ? info.motd || s.address : <span className="faint">{info?.error ?? 'Offline'}</span>}
                  </div>
                </div>
                {info?.online && (
                  <div className="server-meta">
                    {info.players != null && (
                      <span title={info.version}>
                        <Users size={12} /> {info.players.toLocaleString()}
                        {info.maxPlayers ? <span className="faint">/{info.maxPlayers.toLocaleString()}</span> : null}
                      </span>
                    )}
                    {info.latencyMs != null && <Bars ms={info.latencyMs} />}
                  </div>
                )}
                <button className="btn sm primary" disabled={live} title={live ? 'Close the game first' : `Start ${inst.name} and join ${s.address}`} onClick={() => join(s.address)}>
                  Join
                </button>
              </div>
            )
          })}
          {(visible.length > SHOWN || hidden.length > 0) && (
            <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
              {visible.length > SHOWN && !withHidden && (
                <button className="btn ghost sm" onClick={() => setAll((a) => !a)}>
                  {all ? 'Show fewer' : `Show all ${visible.length}`}
                </button>
              )}
              {hidden.length > 0 && (
                <button className="btn ghost sm" onClick={() => setWithHidden((v) => !v)}>
                  {withHidden ? 'Hide them again' : `Show hidden (${hidden.length})`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Bars({ ms }: { ms: number }) {
  const n = ms < 80 ? 4 : ms < 150 ? 3 : ms < 300 ? 2 : 1
  return (
    <span className={cls('ping-bars', n >= 3 ? 'good' : n === 2 ? 'ok' : 'bad')} title={`${ms} ms`}>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={cls(i <= n && 'on')} style={{ height: 3 + i * 2.5 }} />
      ))}
      <span>{ms} ms</span>
    </span>
  )
}
