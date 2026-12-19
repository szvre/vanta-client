import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, ExternalLink, KeyRound, ShieldCheck, X } from 'lucide-react'
import type { Account } from '@shared/types'
import { api, on } from '../lib/api'
import { useStore } from '../lib/store'
import { Modal, Notice, SkinHead } from '../components/ui'
import { cls } from '../lib/format'

type Stage = 'window' | 'xbox' | 'profile' | 'done' | 'error' | 'cancelled'

const STEPS: { id: Stage; label: string; sub: string }[] = [
  { id: 'window', label: 'Microsoft account', sub: "Pick or sign in to your account on Microsoft's page" },
  { id: 'xbox', label: 'Xbox Live', sub: 'Checking your Xbox profile' },
  { id: 'profile', label: 'Minecraft: Java Edition', sub: 'Checking you own the game and loading your profile' }
]
const ORDER: Stage[] = ['window', 'xbox', 'profile', 'done']

/** Sign in with Microsoft: their page opens in a Vanta window, like the Modrinth app. */
export function SignIn() {
  const { closeModal, refreshAccounts } = useStore()
  const [configured, setConfigured] = useState<boolean>()
  const [mode, setMode] = useState<'window' | 'code'>('window')

  useEffect(() => {
    void api.appInfo().then((i) => setConfigured(i.msaConfigured))
  }, [])

  const close = () => {
    void api.cancelSignIn()
    closeModal()
  }

  if (configured === undefined) return null
  if (!configured) return <SetupGuide onReady={() => setConfigured(true)} onClose={closeModal} />
  return (
    <Modal title="Add a Minecraft account" icon={<ShieldCheck size={20} style={{ color: 'var(--accent)' }} />} onClose={close}>
      {mode === 'window' ? (
        <WindowFlow onDone={async () => { await refreshAccounts(); setTimeout(closeModal, 900) }} onUseCode={() => setMode('code')} />
      ) : (
        <CodeFlow onDone={async () => { await refreshAccounts(); setTimeout(closeModal, 900) }} onBack={() => setMode('window')} />
      )}
    </Modal>
  )
}

function WindowFlow({ onDone, onUseCode }: { onDone: () => void; onUseCode: () => void }) {
  const [stage, setStage] = useState<Stage>('window')
  const [err, setErr] = useState('')
  const [account, setAccount] = useState<Account>()
  const started = useRef(false)

  const start = useCallback((selectAccount = true) => {
    setErr('')
    setStage('window')
    api
      .signIn(selectAccount)
      .then((a) => {
        setAccount(a)
        setStage('done')
        onDone()
      })
      .catch((e: Error) => {
        if (/cancel|closed/i.test(e.message)) setStage('cancelled')
        else {
          setErr(e.message)
          setStage('error')
        }
      })
  }, [onDone])

  useEffect(() => {
    const off = on<{ stage: Stage; message: string }>('authProgress', (p) => {
      if (p.stage === 'xbox' || p.stage === 'profile') setStage(p.stage)
    })
    if (!started.current) {
      started.current = true
      start(true)
    }
    return off
  }, [start])

  if (stage === 'done' && account) {
    return (
      <div className="signin-done">
        <SkinHead skinUrl={account.skinUrl} size={56} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{account.name}</div>
          <div className="muted">Signed in. This account is now selected.</div>
        </div>
      </div>
    )
  }

  const at = ORDER.indexOf(stage)
  return (
    <div className="col" style={{ gap: 16 }}>
      {stage === 'cancelled' ? (
        <div className="muted">The Microsoft window was closed before you finished signing in.</div>
      ) : stage === 'error' ? (
        <Notice kind="bad">{err}</Notice>
      ) : (
        <div className="muted">
          A Microsoft window is open. Choose your account (or sign in), and Vanta does the rest. If your account has no password, use{' '}
          <i>Other ways to sign in</i> there (Authenticator, Windows Hello or an email code).
        </div>
      )}
      <div className="signin-steps">
        {STEPS.map((s, i) => {
          const state = stage === 'error' || stage === 'cancelled' ? (i < at ? 'done' : i === at ? 'fail' : 'todo') : i < at ? 'done' : i === at ? 'now' : 'todo'
          return (
            <div key={s.id} className={cls('signin-step', state)}>
              <div className="dot">{state === 'done' ? <Check size={13} /> : state === 'fail' ? <X size={13} /> : state === 'now' ? <span className="spinner" /> : i + 1}</div>
              <div>
                <div className="label">{s.label}</div>
                <div className="faint">{s.sub}</div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost sm" onClick={onUseCode}>
          <KeyRound size={14} /> Use a code instead
        </button>
        {(stage === 'error' || stage === 'cancelled') && (
          <div className="row">
            <button className="btn" onClick={() => start(false)}>Different account</button>
            <button className="btn primary" onClick={() => start(true)}>Try again</button>
          </div>
        )}
      </div>
      <div className="hint">Sign-ins are stored encrypted with Windows data protection, on this PC only.</div>
    </div>
  )
}

/** Fallback: Microsoft's device-code page in the user's own browser. */
function CodeFlow({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState<{ userCode: string; verificationUri: string }>()
  const [msg, setMsg] = useState('Contacting Microsoft…')
  const [err, setErr] = useState('')
  const started = useRef(false)
  useEffect(() => {
    const off = on<{ stage: string; message: string }>('authProgress', (p) => {
      setMsg(p.message)
      if (p.stage === 'done') onDone()
      if (p.stage === 'error') setErr(p.message)
    })
    if (!started.current) {
      started.current = true
      api
        .beginSignIn()
        .then((c) => {
          setCode(c)
          setMsg('Waiting for you to finish in the browser…')
        })
        .catch((e: Error) => setErr(e.message))
    }
    return off
  }, [onDone])
  return (
    <div className="col" style={{ gap: 14 }}>
      {err ? <Notice kind="bad">{err}</Notice> : <div className="muted">Microsoft's page opened in your browser. Type this code there, then sign in.</div>}
      {code ? <div className="code-box">{code.userCode}</div> : <div className="skeleton" style={{ height: 72 }} />}
      <div className="row">
        <button className="btn" disabled={!code} onClick={() => code && navigator.clipboard.writeText(code.userCode)}>
          <Copy size={14} /> Copy code
        </button>
        <button className="btn" disabled={!code} onClick={() => code && api.openExternal(code.verificationUri)}>
          <ExternalLink size={14} /> Open page again
        </button>
        <div className="grow" />
        <button className="btn ghost sm" onClick={() => { void api.cancelSignIn(); onBack() }}>Back</button>
      </div>
      {!err && (
        <div className="row" style={{ gap: 10 }}>
          <span className="spinner" />
          <span className="muted">{msg}</span>
        </div>
      )}
    </div>
  )
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Shown only when this build has no Microsoft app ID yet (a one-time job for whoever publishes Vanta). */
function SetupGuide({ onReady, onClose }: { onReady: () => void; onClose: () => void }) {
  const { saveSettings } = useStore()
  const [id, setId] = useState('')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!GUID.test(id.trim())) return setErr('That does not look like a client ID (it looks like 1a2b3c4d-…-…).')
    try {
      await saveSettings({ msaClientId: id.trim() })
      onReady()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal title="Connect Vanta to Microsoft (one time)" icon={<ShieldCheck size={20} style={{ color: 'var(--accent)' }} />} onClose={onClose}>
      <div className="col" style={{ gap: 14 }}>
        <div className="muted">
          Minecraft only lets launchers sign in once Microsoft and Mojang know the launcher. Modrinth and Lunar did this for their apps; this copy of Vanta
          needs its own. It is a one-time job for you as the person who runs Vanta. Your friends who install your build never see this.
        </div>
        <Notice kind="warn">
          <b>Azure says "Password sign-in isn't available"?</b> Your Microsoft account is passwordless. On that page click <i>Other ways to sign in</i> and
          approve with the Microsoft Authenticator app, Windows Hello / a passkey, or a code sent to your email or phone.
        </Notice>
        <Notice kind="warn">
          <b>Azure says AADSTS90072 "does not exist in tenant 'Microsoft Services'"?</b> A personal account has no Azure directory of its own yet. In a
          private browser window, sign up for a free Azure account (it creates your own directory), then open the portal again and register the app there.
          <div style={{ marginTop: 6 }}>
            <button className="btn sm" onClick={() => api.openExternal('https://azure.microsoft.com/free')}>
              <ExternalLink size={13} /> Create free Azure account
            </button>
          </div>
        </Notice>
        <ol className="setup-steps">
          <li>
            <b>Create the app.</b> In the Azure portal: <i>App registrations → New registration</i>. Choose <i>Personal Microsoft accounts only</i>, and as
            redirect URI pick <i>Public client/native</i> with <code>https://login.microsoftonline.com/common/oauth2/nativeclient</code>.
            <div>
              <button className="btn sm" onClick={() => api.openExternal('https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade')}>
                <ExternalLink size={13} /> Open Azure portal
              </button>
            </div>
          </li>
          <li>
            <b>Ask Mojang to allow it.</b> Minecraft only accepts approved apps. Send the form with your app ID (approval can take a few days).
            <div>
              <button className="btn sm" onClick={() => api.openExternal('https://aka.ms/mce-reviewappid')}>
                <ExternalLink size={13} /> Open Mojang's form
              </button>
            </div>
          </li>
          <li>
            <b>Paste the Application (client) ID here.</b>
            <div className="row" style={{ marginTop: 6 }}>
              <input className="input grow" placeholder="00000000-0000-0000-0000-000000000000" value={id} onChange={(e) => { setId(e.target.value); setErr('') }} onKeyDown={(e) => e.key === 'Enter' && void save()} />
              <button className="btn primary" disabled={!id.trim()} onClick={() => void save()}>
                Save and sign in
              </button>
            </div>
            {err && <div style={{ color: 'var(--bad)', fontSize: 12.5, marginTop: 6 }}>{err}</div>}
          </li>
        </ol>
        <div className="hint">The client ID is public (not a password or secret). You can change it later in Settings → Accounts.</div>
      </div>
    </Modal>
  )
}
