import { useEffect, useState } from 'react'
import { AlertTriangle, FileText, Terminal, Wrench } from 'lucide-react'
import type { Checkup, GameSession, Instance } from '@shared/types'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { FixInstance } from '../dialogs/FixInstance'

/** On Home after Minecraft stopped by itself: what is wrong, and the way to fix it. */
export function Trouble({ inst, session, onConsole }: { inst: Instance; session: GameSession; onConsole: () => void }) {
  const { openModal, run, modsTick } = useStore()
  const [c, setC] = useState<Checkup | null>()
  // a start that failed before Minecraft ran (no account, no internet) says so by itself
  const ran = session.exitCode != null
  useEffect(() => {
    if (!ran) return
    let dead = false
    setC(undefined)
    api
      .checkInstance(inst.id)
      .then((x) => !dead && setC(x))
      .catch(() => !dead && setC(null))
    return () => {
      dead = true
    }
  }, [inst.id, session.startedAt, ran, modsTick])

  const problems = c?.groups.flatMap((g) => g.problems) ?? []
  const solvable = c?.groups.some((g) => g.steps.length)
  return (
    <div className="trouble">
      <div className="trouble-head">
        <span className="trouble-icon">
          <AlertTriangle size={20} />
        </span>
        <div className="grow">
          <div className="trouble-title">{ran ? `${inst.name} crashed` : `${inst.name} couldn't start`}</div>
          <div className="muted">{!ran ? session.problem : c === undefined ? 'Looking for what is wrong…' : problems.length ? (problems.length === 1 ? 'Vanta found the problem:' : `Vanta found ${problems.length} problems:`) : c && !c.groups.length ? 'You changed your mods since then, and they fit together now. Press Play to try again.' : session.problem}</div>
        </div>
      </div>
      {problems.length > 0 && (
        <div className="trouble-list">
          {problems.slice(0, 3).map((p) => (
            <div key={p.title}>
              {p.iconUrl ? <img src={p.iconUrl} alt="" /> : <i />}
              <span>{p.title}</span>
            </div>
          ))}
          {problems.length > 3 && <div className="muted">and {problems.length - 3} more</div>}
        </div>
      )}
      <div className="trouble-btns">
        {ran && (
          <button className="btn primary" disabled={c === undefined} onClick={() => openModal(<FixInstance inst={inst} first={c ?? undefined} />)}>
            {c === undefined ? <span className="spinner" /> : <Wrench size={15} />} {solvable || !c ? 'Fix it' : 'Show details'}
          </button>
        )}
        <button className="btn" onClick={onConsole}>
          <Terminal size={15} /> Console
        </button>
        {session.crashReport && (
          <button className="btn" onClick={() => run(() => api.openCrashReport(session.crashReport!))}>
            <FileText size={15} /> Crash report
          </button>
        )}
        <button className="btn ghost" onClick={() => api.clearGameSession(inst.id)}>
          Dismiss
        </button>
      </div>
    </div>
  )
}
