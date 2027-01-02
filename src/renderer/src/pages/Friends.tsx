import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Gamepad2, MessageSquare, RefreshCw, Send, Server, UserMinus, UserPlus, Users, X } from 'lucide-react'
import type { SocialChatMessage, SocialFriend } from '@shared/types'
import { api, on } from '../lib/api'
import { useStore } from '../lib/store'
import { ago, cls } from '../lib/format'
import { Confirm, Empty, Notice, SkinHead } from '../components/ui'
import { SignIn } from '../dialogs/SignIn'

export function Friends() {
  const { social, openModal, run, notify, accounts } = useStore()
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const friend = social.friends.find((f) => f.uuid === openId)

  useEffect(() => {
    // also when the open one is not in the list any more (another account was picked)
    if (social.friends.length && !social.friends.some((f) => f.uuid === openId)) setOpenId(social.friends[0].uuid)
  }, [social.friends, openId])
  useEffect(() => () => void api.closeChat(), [])

  const add = async () => {
    const n = name.trim()
    if (!n) return
    setAdding(true)
    try {
      const r = await api.addFriend(n)
      notify('success', r.status === 'friends' ? `You and ${n} are now friends` : `Friend request sent to ${n}`)
      setName('')
    } catch (e) {
      notify('error', 'Could not add friend', (e as Error).message)
    } finally {
      setAdding(false)
    }
  }

  if (social.connection === 'disabled' || social.connection === 'unconfigured' || social.connection === 'off' || social.connection === 'no-account') {
    return (
      <div className="page">
        <div className="page-head">
          <div className="grow">
            <h1>Friends</h1>
            <div className="sub">Add friends by username, see when they're online and what they're playing, and chat.</div>
          </div>
        </div>
        {social.connection === 'no-account' ? (
          <Empty icon={<Users size={22} />} title="Sign in to use friends" action={<button className="btn primary" onClick={() => openModal(<SignIn />)}>Add account</button>}>
            Friends are linked to your Minecraft account, so other players can find you by your username.
          </Empty>
        ) : social.connection === 'disabled' ? (
          <Empty icon={<Users size={22} />} title="The online service is switched off">
            You can switch it on again in Settings → Accounts → Advanced.
          </Empty>
        ) : (
          <Empty icon={<Users size={22} />} title="The Vanta online service isn't connected">
            Friends, chat and the Vanta logo in the tab list use the Vanta online service. This copy of Vanta has no service address set yet (Settings → Accounts).
          </Empty>
        )}
      </div>
    )
  }

  const online = social.friends.filter((f) => f.online)
  const offline = social.friends.filter((f) => !f.online)

  return (
    <div className="page friends-page">
      <div className="page-head">
        <div className="grow">
          <h1>Friends</h1>
          <div className="sub">
            {social.me ? <>Signed in as <b style={{ color: 'var(--text)' }}>{social.me.name}</b> · </> : null}
            {online.length} of {social.friends.length} online
          </div>
        </div>
        <form
          className="row add-friend"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input className="input" placeholder="Add a friend by username" value={name} maxLength={16} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))} spellCheck={false} />
          <button className="btn primary" type="submit" disabled={!name.trim() || adding || social.connection !== 'online'}>
            {adding ? <span className="spinner" /> : <UserPlus size={16} />} Add
          </button>
        </form>
      </div>

      {social.connection !== 'online' && (
        <div style={{ marginBottom: 14 }}>
          <Notice kind={social.connection === 'error' ? 'warn' : undefined}>
            <div className="row">
              <span className="grow">{social.connection === 'connecting' ? 'Connecting to the Vanta online service…' : social.error ?? 'Offline'}</span>
              <button className="btn sm" onClick={() => run(() => api.socialReconnect())}>
                <RefreshCw size={13} /> Retry
              </button>
            </div>
          </Notice>
        </div>
      )}

      <div className="friends-layout">
        <div className="friends-list card">
          {social.incoming.length > 0 && (
            <>
              <div className="section-label">Friend requests</div>
              {social.incoming.map((r) => (
                <div key={r.uuid} className="friend-row request">
                  <SkinHead skinUrl={r.skinUrl} size={36} />
                  <div className="grow ellipsis" style={{ fontWeight: 650 }}>
                    {r.name}
                  </div>
                  <button className="btn sm primary icon" title="Accept" onClick={() => run(() => api.respondFriend(r.uuid, true), `You and ${r.name} are now friends`)}>
                    <Check size={15} />
                  </button>
                  <button className="btn sm icon" title="Decline" onClick={() => run(() => api.respondFriend(r.uuid, false))}>
                    <X size={15} />
                  </button>
                </div>
              ))}
            </>
          )}
          {social.friends.length === 0 && social.incoming.length === 0 && (
            <div className="muted" style={{ padding: '22px 6px', fontSize: 13 }}>
              No friends yet. Type a friend's Minecraft username above. They see your request next time they open Vanta.
            </div>
          )}
          {online.length > 0 && <div className="section-label">Online · {online.length}</div>}
          {online.map((f) => (
            <FriendRow key={f.uuid} f={f} active={f.uuid === openId} onClick={() => setOpenId(f.uuid)} />
          ))}
          {offline.length > 0 && <div className="section-label">Offline · {offline.length}</div>}
          {offline.map((f) => (
            <FriendRow key={f.uuid} f={f} active={f.uuid === openId} onClick={() => setOpenId(f.uuid)} />
          ))}
          {social.outgoing.length > 0 && (
            <>
              <div className="section-label">Sent requests</div>
              {social.outgoing.map((r) => (
                <div key={r.uuid} className="friend-row dim">
                  <SkinHead skinUrl={r.skinUrl} size={36} />
                  <div className="grow ellipsis">{r.name}</div>
                  <button className="btn sm ghost" onClick={() => run(() => api.respondFriend(r.uuid, false))}>
                    Cancel
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
        {friend ? (
          <Chat
            key={friend.uuid}
            friend={friend}
            me={social.me?.uuid ?? accounts.activeId ?? ''}
            onRemove={() =>
              openModal(
                <Confirm
                  title={`Remove ${friend.name}?`}
                  body="You'll stop seeing each other's status and can't message until one of you adds the other again."
                  confirmLabel="Remove friend"
                  danger
                  onConfirm={async () => {
                    await run(() => api.removeFriend(friend.uuid))
                    setOpenId(undefined)
                  }}
                />
              )
            }
          />
        ) : (
          <div className="card chat empty-chat">
            <MessageSquare size={26} className="faint" />
            <div className="muted">Pick a friend to chat</div>
          </div>
        )}
      </div>
    </div>
  )
}

function statusLine(f: SocialFriend): string {
  if (!f.online) return f.lastSeen ? `Last online ${ago(f.lastSeen)}` : 'Offline'
  if (f.state === 'playing') return f.game ? `Playing ${f.game}` : 'Playing Minecraft'
  return 'Online in Vanta'
}

function FriendRow({ f, active, onClick }: { f: SocialFriend; active: boolean; onClick: () => void }) {
  return (
    <div className={cls('friend-row', active && 'active', !f.online && 'dim')} onClick={onClick}>
      <div className="friend-head">
        <SkinHead skinUrl={f.skinUrl} size={36} />
        <span className={cls('presence', f.online ? (f.state === 'playing' ? 'playing' : 'on') : 'off')} />
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="ellipsis" style={{ fontWeight: 650 }}>
          {f.name}
        </div>
        <div className="ellipsis friend-status">{statusLine(f)}</div>
      </div>
      {!!f.unread && <span className="unread">{f.unread > 9 ? '9+' : f.unread}</span>}
    </div>
  )
}

function Chat({ friend, me, onRemove }: { friend: SocialFriend; me: string; onRemove: () => void }) {
  const { notify } = useStore()
  const [msgs, setMsgs] = useState<SocialChatMessage[]>()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let dead = false
    api
      .chatHistory(friend.uuid)
      .then((m) => !dead && setMsgs(m))
      .catch((e) => {
        if (!dead) setMsgs([])
        notify('error', 'Could not load messages', (e as Error).message)
      })
    const off = on<SocialChatMessage>('socialMessage', (m) => {
      if (m.from !== friend.uuid && m.to !== friend.uuid) return
      setMsgs((cur) => (cur?.some((x) => x.id === m.id) ? cur : [...(cur ?? []), m]))
      if (m.from === friend.uuid) void api.markRead(friend.uuid)
    })
    return () => {
      dead = true
      off()
    }
  }, [friend.uuid, notify])

  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs])

  const groups = useMemo(() => {
    const out: { day: string; items: SocialChatMessage[] }[] = []
    for (const m of msgs ?? []) {
      const day = new Date(m.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
      if (out.at(-1)?.day !== day) out.push({ day, items: [] })
      out.at(-1)!.items.push(m)
    }
    return out
  }, [msgs])

  const send = async () => {
    const t = text.trim()
    if (!t) return
    setSending(true)
    try {
      const m = await api.sendMessage(friend.uuid, t)
      setMsgs((cur) => (cur?.some((x) => x.id === m.id) ? cur : [...(cur ?? []), m]))
      setText('')
    } catch (e) {
      notify('error', 'Message not sent', (e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="card chat">
      <div className="chat-head">
        <div className="friend-head">
          <SkinHead skinUrl={friend.skinUrl} size={42} />
          <span className={cls('presence', friend.online ? (friend.state === 'playing' ? 'playing' : 'on') : 'off')} />
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15.5 }}>{friend.name}</div>
          <div className="friend-status ellipsis">
            {friend.state === 'playing' ? <Gamepad2 size={12} /> : null} {statusLine(friend)}
            {friend.server && (
              <>
                {' '}
                · <Server size={12} /> {friend.server}
              </>
            )}
          </div>
        </div>
        <button className="btn sm ghost" title="Remove friend" onClick={onRemove}>
          <UserMinus size={15} /> Remove
        </button>
      </div>
      <div className="chat-body" ref={list}>
        {msgs === undefined ? (
          <div className="row" style={{ justifyContent: 'center', padding: 30 }}>
            <span className="spinner" />
          </div>
        ) : msgs.length === 0 ? (
          <div className="faint" style={{ textAlign: 'center', padding: '40px 0', fontSize: 13 }}>
            No messages yet. Say hi to {friend.name}!
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.day}>
              <div className="chat-day">{g.day}</div>
              {g.items.map((m, i) => {
                const mine = m.from !== friend.uuid
                const prev = g.items[i - 1]
                const joined = prev && prev.from === m.from && m.at - prev.at < 120000
                return (
                  <div key={m.id} className={cls('bubble-row', mine && 'mine', joined && 'joined')}>
                    <div className="bubble selectable" title={new Date(m.at).toLocaleTimeString()}>
                      {m.text}
                    </div>
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <input className="input grow" placeholder={`Message ${friend.name}`} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" type="submit" disabled={!text.trim() || sending} aria-label="Send">
          {sending ? <span className="spinner" /> : <Send size={16} />}
        </button>
      </form>
    </div>
  )
}
