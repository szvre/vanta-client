import { BrowserWindow, session, shell } from 'electron'
import { createHash, randomBytes } from 'crypto'
import { AuthError, exchangeCode, MS_AUTHORITY, MS_SCOPE, NATIVE_REDIRECT, type MsTokens } from './microsoft'
import { logger } from '../core/log'

const log = logger('auth-window')

/** Microsoft remembers signed-in accounts here, so later sign-ins show "Choose an account". */
const PARTITION = 'persist:vanta-microsoft'

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

let current: { win: BrowserWindow; reject: (e: Error) => void } | undefined

/**
 * Opens Microsoft's own sign-in page in a Vanta window (OAuth 2.0 authorization code + PKCE,
 * the flow Microsoft documents for desktop apps). The page is Microsoft's: Vanta never sees the
 * password, only the one-time code Microsoft hands back on its "nativeclient" redirect, which
 * is exchanged for tokens with the PKCE verifier that never left this process.
 */
export function signInWithWindow(clientId: string, parent: BrowserWindow | undefined, opts: { selectAccount: boolean; loginHint?: string }): Promise<MsTokens> {
  current?.reject(new AuthError('Sign-in cancelled', 'cancelled'))
  const verifier = b64url(randomBytes(32))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  const state = b64url(randomBytes(16))
  const url = new URL(`${MS_AUTHORITY}/authorize`)
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: NATIVE_REDIRECT,
    response_mode: 'query',
    scope: MS_SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    prompt: opts.selectAccount ? 'select_account' : 'login',
    ...(opts.loginHint ? { login_hint: opts.loginHint } : {})
  }).toString()

  const ses = session.fromPartition(PARTITION)
  const win = new BrowserWindow({
    width: 520,
    height: 700,
    parent,
    modal: !!parent,
    show: false,
    title: 'Sign in to Vanta Client',
    backgroundColor: '#1b1b1f',
    autoHideMenuBar: true,
    minimizable: false,
    maximizable: false,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.setMenu(null)
  win.once('ready-to-show', () => {
    win.show()
    if (!parent) {
      // asked for in the game: it must not open behind it
      win.setAlwaysOnTop(true)
      win.focus()
    }
  })

  return new Promise<MsTokens>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      current = undefined
      ses.webRequest.onBeforeRequest(null)
      if (!win.isDestroyed()) win.close()
      fn()
    }
    current = { win, reject: (e) => finish(() => reject(e)) }

    // Catch Microsoft's redirect back to the native-client URL before it loads.
    ses.webRequest.onBeforeRequest({ urls: [`${NATIVE_REDIRECT}*`] }, (details, cb) => {
      cb({ cancel: true })
      const back = new URL(details.url)
      const err = back.searchParams.get('error')
      const code = back.searchParams.get('code')
      if (back.searchParams.get('state') !== state) {
        finish(() => reject(new AuthError('Sign-in reply did not match this request. Try again.', 'state')))
      } else if (err) {
        const desc = back.searchParams.get('error_description')?.split(/\r?\n/)[0]
        const msg =
          err === 'access_denied'
            ? 'Sign-in was cancelled on the Microsoft page.'
            : err === 'unauthorized_client' || err === 'invalid_client' || err === 'invalid_request'
              ? `Microsoft refused this app (${err}). Check the Azure app registration: personal accounts and the redirect URI ${NATIVE_REDIRECT} (see docs/SETUP.md).`
              : desc || `Microsoft sign-in failed (${err})`
        finish(() => reject(new AuthError(msg, err)))
      } else if (code) {
        finish(() => {
          exchangeCode(clientId, code, verifier).then(resolve, reject)
        })
      }
    })

    // Links such as "Forgot password" or "Create one" that open new windows go to the real browser.
    win.webContents.setWindowOpenHandler(({ url: u }) => {
      if (/^https:\/\//.test(u)) void shell.openExternal(u)
      return { action: 'deny' }
    })
    // Only https pages (Microsoft's sign-in and the identity providers it uses).
    win.webContents.on('will-navigate', (e, u) => {
      if (!/^https:\/\//.test(u)) e.preventDefault()
    })
    win.webContents.on('did-fail-load', (_e, code, desc, u, isMain) => {
      if (isMain && code !== -3 && !u.startsWith(NATIVE_REDIRECT)) {
        log.warn(`sign-in page failed to load: ${desc} (${code})`)
        finish(() => reject(new AuthError(`Could not reach Microsoft's sign-in page (${desc}). Check your internet connection.`, 'network')))
      }
    })
    win.on('closed', () => finish(() => reject(new AuthError('Sign-in window closed', 'cancelled'))))
    void win.loadURL(url.toString())
  })
}

export function cancelWindowSignIn(): void {
  current?.reject(new AuthError('Sign-in cancelled', 'cancelled'))
}

/** Forgets the Microsoft accounts remembered in the sign-in window. */
export async function forgetMicrosoftAccounts(): Promise<void> {
  await session.fromPartition(PARTITION).clearStorageData()
}
