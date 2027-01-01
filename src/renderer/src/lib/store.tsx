import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AccountsState, AppInfo, ConsoleLine, GameSession, Instance, Settings, SocialState, TaskProgress, ToastMessage } from '@shared/types'
import { THEMES, christmasSeason } from '@shared/types'
import { keepOrder, pickInstance } from '@shared/order'
import { api, on } from './api'
import { warmLists } from './installed'
import { setLanguage } from './i18n'

export type Page = 'home' | 'mods' | 'skins' | 'screenshots' | 'friends' | 'servers' | 'bedrock' | 'settings'

interface Toast extends ToastMessage {
  id: number
}

export type ModsTab = 'installed' | 'browse' | 'performance'

interface Store {
  page: Page
  go(p: Page, opts?: { settingsTab?: string; modsTab?: ModsTab }): void
  settingsTab: string
  modsTab: ModsTab
  setModsTab(t: ModsTab): void
  social: SocialState
  info?: AppInfo
  settings?: Settings
  saveSettings(patch: Partial<Settings>): Promise<void>
  instances: Instance[]
  selected?: Instance
  select(id: string): void
  accounts: AccountsState
  tasks: Record<string, TaskProgress>
  sessions: Record<string, GameSession>
  consoleOf(id: string): ConsoleLine[]
  consoleVersion: number
  toasts: Toast[]
  notify(kind: ToastMessage['kind'], title: string, body?: string): void
  dismiss(id: number): void
  refreshInstances(): Promise<void>
  refreshAccounts(): Promise<void>
  icons: Record<string, string | null>
  modal: ReactNode | null
  openModal(node: ReactNode): void
  closeModal(): void
  run<T>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined>
  wifiTick: number
  modsTick: number
  shotsTick: number
}

/** The page is laid out in window pixels divided by the interface size, which media queries don't see. */
function fitWindow(): void {
  const root = document.documentElement
  const zoom = Number(root.style.zoom) || 1
  const w = window.innerWidth / zoom
  const h = window.innerHeight / zoom
  root.classList.toggle('tight', w < 1060)
  root.classList.toggle('narrow', w < 960)
  root.classList.toggle('narrower', w < 740)
  root.classList.toggle('roomy', w >= 1400 && h >= 850)
  root.classList.toggle('low', h < 700)
  root.classList.toggle('lower', h < 545)
}
window.addEventListener('resize', fitWindow)

const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('store missing')
  return s
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<Page>(() => (/page=(\w+)/.exec(location.hash)?.[1] as Page) || 'home')
  const [settingsTab, setSettingsTab] = useState(() => /tab=(\w+)/.exec(location.hash)?.[1] || 'general')
  const [modsTab, setModsTab] = useState<ModsTab>('installed')
  const [social, setSocial] = useState<SocialState>({ connection: 'off', friends: [], incoming: [], outgoing: [] })
  const [info, setInfo] = useState<AppInfo>()
  const [settings, setSettings] = useState<Settings>()
  const [instances, setInstances] = useState<Instance[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const order = useRef<string[]>([])
  const startWith = useRef<(string | undefined)[]>([])
  const live = useRef<Record<string, GameSession['status']>>({})
  const [accounts, setAccounts] = useState<AccountsState>({ accounts: [] })
  const [tasks, setTasks] = useState<Record<string, TaskProgress>>({})
  const [sessions, setSessions] = useState<Record<string, GameSession>>({})
  const consoleRef = useRef<Record<string, ConsoleLine[]>>({})
  const [consoleVersion, setConsoleVersion] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [icons, setIcons] = useState<Record<string, string | null>>({})
  const [modal, setModal] = useState<ReactNode | null>(null)
  const pageRef = useRef(page)
  pageRef.current = page
  useEffect(() => void (selectedId && warmLists(selectedId)), [selectedId])
  const [wifiTick, setWifiTick] = useState(0)
  const [modsTick, setModsTick] = useState(0)
  const [shotsTick, setShotsTick] = useState(0)
  const toastId = useRef(1)

  const notify = useCallback((kind: ToastMessage['kind'], title: string, body?: string) => {
    const id = toastId.current++
    setToasts((t) => [...t.slice(-3), { id, kind, title, body }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 4500)
  }, [])
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const refreshInstances = useCallback(async () => {
    const list = keepOrder(order.current, await api.listInstances())
    order.current = list.map((i) => i.id)
    setInstances(list)
    // icons for instances with custom images
    const next: Record<string, string | null> = {}
    await Promise.all(
      list.map(async (i) => {
        next[i.id] = i.icon && !i.icon.startsWith('builtin:') ? await api.instanceIcon(i.id).catch(() => null) : null
      })
    )
    setIcons(next)
    setSelectedId((cur) => pickInstance(order.current, cur, ...startWith.current))
  }, [])

  /** Remembered, so Vanta opens on the same instance again. */
  const select = useCallback((id: string) => {
    setSelectedId(id)
    void api.updateSettings({ lastInstanceId: id }).catch(() => undefined)
  }, [])

  const refreshAccounts = useCallback(async () => setAccounts(await api.accounts()), [])

  useEffect(() => {
    void (async () => {
      const [i, s] = await Promise.all([api.appInfo(), api.getSettings()])
      setInfo(i)
      setSettings(s)
      startWith.current = [s.defaultInstanceId, s.lastInstanceId]
      await Promise.all([refreshInstances(), refreshAccounts()])
      api.socialState().then(setSocial).catch(() => undefined)
      const sess = await api.gameSessions()
      setSessions(Object.fromEntries(sess.map((x) => [x.instanceId, x])))
    })()
    const offs = [
      on<TaskProgress>('task', (t) =>
        setTasks((cur) => {
          const next = { ...cur, [t.id]: t }
          if (t.status !== 'running') setTimeout(() => setTasks((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== t.id))), t.status === 'done' ? 1200 : 8000)
          return next
        })
      ),
      on<GameSession>('game', (g) => {
        setSessions((cur) => ({ ...cur, [g.instanceId]: g }))
        // a game that starts, from wherever it was started, is the one Home shows
        if (g.status === 'preparing' && live.current[g.instanceId] !== 'preparing') select(g.instanceId)
        live.current[g.instanceId] = g.status
      }),
      on<ConsoleLine>('console', (l) => {
        const arr = (consoleRef.current[l.instanceId] ??= [])
        arr.push(l)
        if (arr.length > 3000) arr.splice(0, arr.length - 3000)
        setConsoleVersion((v) => v + 1)
      }),
      on<ToastMessage>('toast', (t) => notify(t.kind, t.title, t.body)),
      on('instances', () => void refreshInstances()),
      on('accounts', () => void refreshAccounts()),
      // closed to the tray: opens like a fresh start next time, only the instance stays
      on('closed', () => {
        setPage('home')
        setSettingsTab('general')
        setModsTab('installed')
      }),
      on('wifi', () => setWifiTick((v) => v + 1)),
      on<{ instanceId: string }>('mods', ({ instanceId }) => {
        setModsTick((v) => v + 1)
        if (pageRef.current !== 'mods') void warmLists(instanceId) // the Mods page looks for itself
      }),
      on('screenshots', () => setShotsTick((v) => v + 1)),
      on<SocialState>('social', setSocial)
    ]
    return () => offs.forEach((o) => o())
  }, [notify, refreshInstances, refreshAccounts, select])

  // theme + accent
  useEffect(() => {
    if (!settings) return
    const root = document.documentElement
    root.style.setProperty('--accent', settings.accent)
    const th = THEMES.find((t) => t.id === settings.theme && (!t.id.startsWith('christmas') || christmasSeason())) ?? THEMES[0]
    root.dataset.theme = th.id
    // panels step up from the theme's panel colour; borders likewise
    root.style.setProperty('--bg', th.bg)
    root.style.setProperty('--bg-2', `color-mix(in srgb, ${th.bg} 70%, ${th.panel})`)
    root.style.setProperty('--panel', th.panel)
    root.style.setProperty('--panel-2', `color-mix(in srgb, ${th.panel} 78%, #ffffff 4%)`)
    root.style.setProperty('--panel-3', `color-mix(in srgb, ${th.panel} 70%, #ffffff 7%)`)
    // outlines are a faint neutral grey on every theme (not tinted with the theme colour)
    root.style.setProperty('--border', 'rgba(255, 255, 255, 0.07)')
    root.style.setProperty('--border-2', 'rgba(255, 255, 255, 0.11)')
    root.classList.toggle('reduce-motion', settings.reduceMotion)
    root.classList.toggle('corners-square', settings.corners === 'square')
    root.classList.toggle('corners-round', settings.corners === 'round')
    root.classList.toggle('sidebar-icons', settings.sidebarCompact)
    root.classList.toggle('plain-bg', settings.heroGrid === false)
    root.style.zoom = String((settings.uiScale ?? 115) / 100)
    fitWindow()
    // readable text on the accent colour
    const c = settings.accent.replace('#', '')
    const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255
    root.style.setProperty('--accent-ink', lum > 0.55 ? '#0b0b10' : '#ffffff')
    // buttons: primary colour (default the accent) and the ordinary button background
    const bc = settings.buttonColor || settings.accent
    root.style.setProperty('--btn', bc)
    const b = bc.replace('#', '')
    const bl = (0.299 * parseInt(b.slice(0, 2), 16) + 0.587 * parseInt(b.slice(2, 4), 16) + 0.114 * parseInt(b.slice(4, 6), 16)) / 255
    root.style.setProperty('--btn-ink', bl > 0.55 ? '#0b0b10' : '#ffffff')
    // cards, tiles, panels and ordinary buttons share one colour when the user picks one
    if (settings.buttonBg) {
      const c = settings.buttonBg
      root.style.setProperty('--panel', c)
      root.style.setProperty('--panel-2', `color-mix(in srgb, ${c} 90%, #ffffff 5%)`)
      root.style.setProperty('--panel-3', `color-mix(in srgb, ${c} 82%, #ffffff 9%)`)
      root.style.setProperty('--btn-bg', `color-mix(in srgb, ${c} 90%, #ffffff 5%)`)
    } else root.style.removeProperty('--btn-bg')
    // sidebars and top bar
    if (settings.frameColor) root.style.setProperty('--frame', settings.frameColor)
    else root.style.removeProperty('--frame')
    setLanguage(settings.language === 'de' ? 'de' : 'en')
  }, [settings])

  const saveSettings = useCallback(
    async (patch: Partial<Settings>) => {
      try {
        setSettings(await api.updateSettings(patch))
      } catch (e) {
        notify('error', 'Could not save the setting', (e as Error).message)
      }
    },
    [notify]
  )

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, okMsg?: string) => {
      try {
        const r = await fn()
        if (okMsg) notify('success', okMsg)
        return r
      } catch (e) {
        notify('error', 'Something went wrong', (e as Error).message)
        return undefined
      }
    },
    [notify]
  )

  const value = useMemo<Store>(
    () => ({
      page,
      go: (p, opts) => {
        if (opts?.settingsTab) setSettingsTab(opts.settingsTab)
        // Mods opens on what is installed, unless a button asks for Browse
        if (opts?.modsTab) setModsTab(opts.modsTab)
        else if (p === 'mods' && page !== 'mods') setModsTab('installed')
        setPage(p)
      },
      settingsTab,
      modsTab,
      setModsTab,
      social,
      info,
      settings,
      saveSettings,
      instances,
      selected: instances.find((i) => i.id === selectedId),
      select,
      accounts,
      tasks,
      sessions,
      consoleOf: (id) => consoleRef.current[id] ?? [],
      consoleVersion,
      toasts,
      notify,
      dismiss,
      refreshInstances,
      refreshAccounts,
      icons,
      modal,
      openModal: setModal,
      closeModal: () => setModal(null),
      run,
      wifiTick,
      modsTick,
      shotsTick
    }),
    [page, settingsTab, modsTab, social, info, settings, saveSettings, instances, selectedId, accounts, tasks, sessions, consoleVersion, toasts, notify, dismiss, refreshInstances, refreshAccounts, icons, modal, run, wifiTick, modsTick, shotsTick]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function isActive(s?: GameSession): boolean {
  return !!s && ['preparing', 'launching', 'running', 'stopping'].includes(s.status)
}
