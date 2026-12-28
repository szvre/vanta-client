import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Box, CheckCircle2, ChevronDown, FileCheck2, Play, Trash2, Undo2, Wrench } from 'lucide-react'
import type { Checkup, FixStep, Instance, ModProblem, ProblemGroup } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { cls } from '../lib/format'
import { Modal, Notice, Progress } from '../components/ui'

const CHIP: Record<FixStep['kind'], [string, string]> = {
  update: ['Newer version', 'ok'],
  older: ['Older version', 'accent'],
  add: ['Added', 'ok'],
  on: ['Switched on', 'ok'],
  again: ['Downloaded again', 'accent'],
  remove: ['Removed', 'bad'],
  off: ['Switched off', 'warn'],
  loader: ['Changed', 'accent'],
  java: ['Changed', 'accent'],
  files: ['Checked', 'accent']
}

function Pic({ url, kind }: { url?: string | null; kind?: FixStep['kind'] }) {
  if (url) return <img className="mod-icon sm" src={url} alt="" loading="lazy" />
  return <div className="mod-icon sm">{kind === 'files' ? <FileCheck2 size={18} /> : kind === 'java' || kind === 'loader' ? <Wrench size={18} /> : <Box size={18} />}</div>
}

/** before it is done: what will happen, not what has */
const SOON: Partial<Record<FixStep['kind'], string>> = { add: 'Add', on: 'Switch on', again: 'Download again', remove: 'Remove', off: 'Switch off', loader: 'Change', java: 'Change', files: 'Check' }

function Step({ s, done }: { s: FixStep; done?: boolean }) {
  const [was, tone] = CHIP[s.kind]
  const label = (!done && SOON[s.kind]) || was
  return (
    <div className="fix-step">
      <Pic url={s.iconUrl} kind={s.kind} />
      <div className="grow">
        <div className="fix-name">{s.name}</div>
        {(s.from || s.to) && (
          <div className="fix-ver">
            {s.from && <span>{s.from}</span>}
            {s.from && s.to && <ArrowRight size={13} />}
            {s.to && <span className="to">{s.to}</span>}
          </div>
        )}
        {s.why && <div className="fix-why">{s.why}</div>}
      </div>
      <span className={cls('chip', tone)}>{label}</span>
    </div>
  )
}

function Problem({ p }: { p: ModProblem }) {
  return (
    <div className="fix-problem">
      <Pic url={p.iconUrl} />
      <div className="grow">
        <div className="fix-name">{p.title}</div>
        {p.text && <div className="fix-why">{p.text}</div>}
      </div>
    </div>
  )
}

function Group({ g }: { g: ProblemGroup }) {
  const go = g.steps.filter((s) => s.kind === 'remove')
  const rest = g.steps.filter((s) => s.kind !== 'remove')
  return (
    <div className="fix-group">
      {g.problems.map((p) => (
        <Problem key={p.title} p={p} />
      ))}
      {rest.length > 0 && (
        <div className="fix-steps">
          <div className="fix-label">
            <Wrench size={14} /> Vanta fixes it like this
          </div>
          {rest.map((s) => (
            <Step key={s.kind + s.name} s={s} />
          ))}
        </div>
      )}
      {go.length > 0 && (
        <div className="fix-steps">
          <div className="fix-label bad">
            <Trash2 size={14} /> {go.length === 1 ? 'This mod has to go' : 'These mods have to go'}
          </div>
          {go.map((s) => (
            <Step key={s.kind + s.name} s={s} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Shows everything that keeps an instance from starting, and puts it right with one click. */
export function FixInstance({ inst, first }: { inst: Instance; first?: Checkup }) {
  const { closeModal, tasks, run, notify } = useStore()
  const [c, setC] = useState<Checkup | undefined>(first)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<'fix' | 'files' | 'undo'>()
  const [done, setDone] = useState<FixStep[]>()
  const [exact, setExact] = useState(false)
  const task = Object.values(tasks).find((t) => t.instanceId === inst.id && t.status === 'running')

  // a new view starts at its top
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    for (let e = box.current?.parentElement; e; e = e.parentElement) e.scrollTop = 0
  }, [done])

  const look = useCallback(() => {
    setErr('')
    api.checkInstance(inst.id).then(setC).catch((e) => setErr(e.message))
  }, [inst.id])
  useEffect(() => {
    if (!first) look()
  }, [first, look])

  const steps = c?.groups.flatMap((g) => g.steps) ?? []
  const count = c?.groups.reduce((n, g) => n + g.problems.length, 0) ?? 0
  const fixNow = async (): Promise<void> => {
    setBusy('fix')
    setErr('')
    try {
      const after = await api.fixInstance(inst.id)
      setDone(steps)
      setC(after)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(undefined)
    }
  }
  const good = c && !c.groups.length
  const removes = steps.some((s) => s.kind === 'remove')

  return (
    <Modal
      title={good ? (done ? 'Fixed' : 'No problems found') : `What's wrong with ${inst.name}`}
      size="wide"
      onClose={() => busy !== 'fix' && closeModal()}
      footer={
        good ? (
          <>
            {done?.some((s) => !['java', 'files'].includes(s.kind)) && (
              <button
                className="btn ghost fix-left"
                disabled={!!busy}
                onClick={async () => {
                  setBusy('undo')
                  const ok = await run(async () => (await api.undoMods(inst.id, 'mod'), true))
                  setBusy(undefined)
                  if (ok) {
                    notify('success', 'Your mods are back the way they were')
                    closeModal()
                  }
                }}
              >
                <Undo2 size={15} /> Undo
              </button>
            )}
            {!done && (
              <button
                className="btn"
                disabled={!!busy}
                onClick={async () => {
                  setBusy('files')
                  await run(() => api.repairInstance(inst.id))
                  setBusy(undefined)
                }}
              >
                {busy === 'files' ? <span className="spinner" /> : <FileCheck2 size={15} />} Check game files too
              </button>
            )}
            <button
              className="btn primary"
              disabled={!!busy}
              onClick={() => {
                closeModal()
                void run(() => api.launch(inst.id))
              }}
            >
              <Play size={15} fill="currentColor" /> Play
            </button>
          </>
        ) : (
          <>
            {steps.length > 0 && <span className="fix-left hint">You can undo this afterwards.</span>}
            <button className="btn ghost" disabled={busy === 'fix'} onClick={closeModal}>
              Close
            </button>
            {c && steps.length === 0 ? (
              <button className="btn primary" onClick={() => (setC(undefined), look())}>
                Check again
              </button>
            ) : (
              <button className="btn primary" disabled={!c || !!busy} onClick={fixNow}>
                {busy === 'fix' ? <span className="spinner" /> : <Wrench size={15} />} {removes && steps.every((s) => s.kind === 'remove') ? 'Remove and fix' : 'Fix everything'}
              </button>
            )}
          </>
        )
      }
    >
      <div className="fix" ref={box}>
        {err && <Notice kind="bad">{err}</Notice>}
        {!c && !err && (
          <div className="fix-wait">
            <span className="spinner big" />
            <div>
              <b>Checking every mod</b>
              <div className="muted">Vanta looks for versions that work together. This can take a moment.</div>
            </div>
          </div>
        )}
        {busy && task && (
          <div className="fix-busy">
            <div className="muted">{task.stage}</div>
            <Progress done={task.done} total={task.total} />
          </div>
        )}
        {c?.offline && <Notice kind="warn">Modrinth can't be reached, so Vanta couldn't look up every version. Check your internet connection and try again.</Notice>}
        {good && (
          <div className="fix-good">
            <CheckCircle2 size={26} />
            <div>
              <b>{done ? 'Everything fits together now' : 'Your mods fit together'}</b>
              <div className="muted">{done ? `${inst.name} is ready to play.` : 'Every mod works with this Minecraft version and with the others.'}</div>
            </div>
          </div>
        )}
        {good && done && (
          <div className="fix-group">
            <div className="fix-steps flat">
              {done.map((s) => (
                <Step key={s.kind + s.name} done s={s.kind === 'remove' ? { ...s, why: undefined } : s} />
              ))}
            </div>
          </div>
        )}
        {c && !good && (
          <>
            {done && <Notice kind="warn">Vanta fixed part of it. This is still left:</Notice>}
            <div className="fix-sum">{count === 1 ? 'One problem keeps this instance from working.' : `${count} problems keep this instance from working.`}</div>
            {c.groups.map((g, i) => (
              <Group key={i} g={g} />
            ))}
            {c.exact.length > 0 && (
              <div className="fix-exact">
                <button className="btn ghost sm" aria-expanded={exact} onClick={() => setExact(!exact)}>
                  <ChevronDown size={15} style={{ transform: exact ? 'rotate(180deg)' : undefined }} /> What Minecraft said
                </button>
                {exact && <pre>{c.exact.join('\n')}</pre>}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
