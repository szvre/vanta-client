import { useEffect, useState } from 'react'
import { ArrowUpCircle, Box, CheckCircle2, ChevronDown, CircleAlert, Copy, Play, Sparkles } from 'lucide-react'
import type { Instance, UpgradeMod, UpgradePlan, UpgradeResult, UpgradeTarget } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { cls, loaderLine } from '../lib/format'
import { Modal, Notice, Progress } from '../components/ui'
import { noClient } from '../lib/client'
import { InstanceIcon } from '../components/InstanceIcon'

const month = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

function Pic({ url }: { url?: string | null }) {
  return url ? <img className="mod-icon sm" src={url} alt="" loading="lazy" /> : <div className="mod-icon sm"><Box size={18} /></div>
}

function List({ title, tone, icon, mods, say, open: start }: { title: string; tone: string; icon: React.ReactNode; mods: UpgradeMod[]; say: (m: UpgradeMod) => string; open?: boolean }) {
  const [open, setOpen] = useState(!!start)
  if (!mods.length) return null
  return (
    <div className="up-part">
      <button className={cls('up-part-head', tone)} aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon}
        <span className="grow">{title}</span>
        <b>{mods.length}</b>
        <ChevronDown size={16} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      {open && (
        <div className="up-mods">
          {mods.map((m) => (
            <div key={m.name + m.from} className="fix-step">
              <Pic url={m.iconUrl} />
              <div className="grow">
                <div className="fix-name">{m.name}</div>
                <div className="fix-why">{say(m)}</div>
              </div>
              {m.test && <span className="chip warn">Test version</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Moves an instance to a newer Minecraft version, and shows beforehand which mods come along. */
export function UpgradeInstance({ inst, back }: { inst: Instance; back?: React.ReactNode }) {
  const { closeModal, tasks, run, select } = useStore()
  const [list, setList] = useState<UpgradeTarget[]>()
  const [mc, setMc] = useState<string>()
  const [plans, setPlans] = useState<Record<string, UpgradePlan>>({})
  const [copy, setCopy] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<UpgradeResult>()
  const modded = inst.loader !== 'vanilla'
  const plan = mc ? plans[mc] : undefined
  const task = Object.values(tasks).find((t) => t.status === 'running' && (t.instanceId === inst.id || t.title.startsWith('Installing')))

  useEffect(() => {
    api
      .upgradeTargets(inst.id)
      .then((l) => {
        setList(l)
        // the newest version most of the mods are out for, if possible one the in-game client is out for too
        const best = Math.max(0, ...l.map((v) => v.ready))
        setMc(((inst.vantaMod && l.find((v) => v.vanta && v.ready >= best * 0.85)) || l.find((v) => v.ready >= best * 0.92))?.id)
      })
      .catch((e) => setErr(e.message))
  }, [inst.id, inst.vantaMod])
  useEffect(() => {
    if (!mc || plans[mc]) return
    setErr('')
    api
      .planUpgrade(inst.id, mc)
      .then((p) => setPlans((all) => ({ ...all, [mc]: p })))
      .catch((e) => setErr(e.message))
  }, [inst.id, mc, plans])

  const go = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    try {
      const r = await api.upgradeInstance(inst.id, mc!, copy)
      select(r.instanceId)
      setDone(r)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Modal
        title="Upgrade finished"
        size="wide"
        onClose={closeModal}
        footer={
          <>
            <button className="btn ghost" onClick={closeModal}>
              Close
            </button>
            <button className="btn primary" onClick={() => (closeModal(), void run(() => api.launch(done.instanceId)))}>
              <Play size={15} fill="currentColor" /> Play
            </button>
          </>
        }
      >
        <div className="fix">
          <div className="fix-good">
            <CheckCircle2 size={26} />
            <div>
              <b>{done.name} is ready</b>
              <div className="muted">
                {modded ? `${done.updated} mod${done.updated === 1 ? '' : 's'} moved to Minecraft ${mc}, and they fit together.` : `It runs Minecraft ${mc} now.`}
                {copy ? ` ${inst.name} is still there, unchanged.` : ''}
              </div>
            </div>
          </div>
          {done.off.length > 0 && (
            <div className="fix-group">
              <div className="fix-steps flat">
                <div className="fix-label warn">
                  <CircleAlert size={14} /> Switched off for now
                </div>
                {done.off.map((m) => (
                  <div key={m.name} className="fix-step">
                    <Pic url={m.iconUrl} />
                    <div className="grow">
                      <div className="fix-name">{m.name}</div>
                      <div className="fix-why">{m.why}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {done.off.length > 0 && <div className="hint">They are still in the instance. When a version for {mc} comes out, Mods shows it as an update.</div>}
        </div>
      </Modal>
    )

  return (
    <Modal
      title={`Upgrade ${inst.name}`}
      icon={
        <>
          {!busy && back}
          <InstanceIcon inst={inst} size={34} />
        </>
      }
      size="wide"
      onClose={() => !busy && closeModal()}
      footer={
        <>
          <button className="btn ghost" disabled={busy} onClick={closeModal}>
            {list?.length === 0 ? 'Close' : 'Cancel'}
          </button>
          {list?.length !== 0 && (
            <button className="btn primary" disabled={!plan || busy} onClick={go}>
              {busy ? <span className="spinner" /> : <ArrowUpCircle size={16} />} {mc ? `Upgrade to ${mc}` : 'Upgrade'}
            </button>
          )}
        </>
      }
    >
      <div className="fix">
        {err && <Notice kind="bad">{err}</Notice>}
        {!list && !err && <div className="skeleton" style={{ height: 300 }} />}
        {list?.length === 0 && (
          <div className="fix-good">
            <CheckCircle2 size={26} />
            <div>
              <b>You already have the newest version</b>
              <div className="muted">{loaderLine(inst)} is the newest one this instance can use.</div>
            </div>
          </div>
        )}
        {busy && (
          <div className="fix-busy tall">
            <b>{task?.title ?? 'Upgrading'}</b>
            <div className="muted">{task?.stage ?? 'Please wait…'}</div>
            <Progress done={task?.done ?? 0} total={task?.total ?? 0} />
            <div className="hint">Vanta checks that all mods work together before it changes anything.</div>
          </div>
        )}
        {!busy && list && list.length > 0 && (
          <>
            <div>
              <div className="up-label">Minecraft version</div>
              <div className="up-versions" role="radiogroup" aria-label="Minecraft version">
                {list.slice(0, 8).map((v) => {
                  const p = plans[v.id]
                  const ready = p ? p.ready.length + p.same.length : v.ready
                  return (
                    <button key={v.id} role="radio" aria-checked={v.id === mc} className={cls('up-version', v.id === mc && 'on')} onClick={() => setMc(v.id)}>
                      <b>{v.id}</b>
                      <span className="muted">{month(v.date)}</span>
                      {modded && v.total > 0 && (
                        <>
                          <Progress done={ready} total={v.total} />
                          <span className="up-count">
                            {ready} of {v.total} mods
                          </span>
                        </>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
            <div>
              <div className="up-label">What happens to {inst.name}</div>
              <div className="up-ways" role="radiogroup" aria-label="How to upgrade">
                <button role="radio" aria-checked={copy} className={cls('up-way', copy && 'on')} onClick={() => setCopy(true)}>
                  <Copy size={19} />
                  <span>
                    <b>
                      Make a new instance <span className="chip accent">Recommended</span>
                    </b>
                    <span className="muted">It gets your worlds, settings and mods. {inst.name} stays as it is.</span>
                  </span>
                </button>
                <button role="radio" aria-checked={!copy} className={cls('up-way', !copy && 'on')} onClick={() => setCopy(false)}>
                  <Sparkles size={19} />
                  <span>
                    <b>Replace this one</b>
                    <span className="muted">{inst.name} itself moves to {mc}. Worlds you open in {mc} can't be opened in {inst.mcVersion} again.</span>
                  </span>
                </button>
              </div>
            </div>
            {modded && !plan && !err && <div className="skeleton" style={{ height: 150 }} />}
            {modded && plan && (
              <div>
                <div className="up-label">Your mods</div>
                <div className="up-parts">
                  <List title={`No version for ${plan.mc} yet`} tone="warn" icon={<CircleAlert size={17} />} mods={plan.missing} open={plan.missing.length <= 4} say={(m) => (m.unknown ? "Not on Modrinth, so Vanta can't look for a new version. It is switched off." : 'It is switched off until there is one.')} />
                  <List title={`Ready for ${plan.mc}`} tone="ok" icon={<CheckCircle2 size={17} />} mods={plan.ready} say={(m) => `${m.from ?? '?'} → ${m.to}`} />
                  <List title="Work as they are" tone="ok" icon={<CheckCircle2 size={17} />} mods={plan.same} say={(m) => m.from ?? ''} />
                </div>
                {!plan.vanta && inst.vantaMod && inst.loader === 'fabric' && (
                  <div style={{ marginTop: 12 }}>
                    <Notice kind="info">{noClient('fabric', plan.mc, undefined)}</Notice>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
