import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type {
  AccountInfo,
  InstallProgress,
  LaunchState,
  LauncherSettings,
  ManifestInfo,
  McVersionEntry,
  ProfileConfig,
  SystemInfo
} from '@shared/types'
import { api } from '../api'

export type Page = 'dashboard' | 'versions' | 'profiles' | 'console' | 'settings'
export type LoginModalState = 'closed' | 'waiting-browser' | 'error' | 'offline'

interface Store {
  page: Page
  setPage: (p: Page) => void

  account: AccountInfo | null
  accounts: AccountInfo[]
  profiles: ProfileConfig[]
  activeProfile: ProfileConfig | null
  settings: LauncherSettings | null
  system: SystemInfo | null
  manifest: ManifestInfo | null
  installed: McVersionEntry[]

  launchState: LaunchState
  logLines: string[]
  installProgress: Record<string, InstallProgress>

  loginModal: LoginModalState
  loginError: string | null
  openLogin: () => void
  openOfflineLogin: () => void
  closeLogin: () => void

  refreshSettings: () => Promise<void>
  refreshProfiles: () => Promise<void>
  refreshInstalled: () => Promise<void>
  refreshManifest: () => Promise<void>
  refreshAccounts: () => Promise<void>
  switchAccount: (id: string) => Promise<void>
  removeAccount: (id: string) => Promise<void>
  setAccount: (a: AccountInfo | null) => void
}

const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}

const MAX_LOG_LINES = 120

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [page, setPage] = useState<Page>('dashboard')
  const [account, setAccount] = useState<AccountInfo | null>(null)
  const [accounts, setAccounts] = useState<AccountInfo[]>([])
  const [profiles, setProfiles] = useState<ProfileConfig[]>([])
  const [settings, setSettings] = useState<LauncherSettings | null>(null)
  const [system, setSystem] = useState<SystemInfo | null>(null)
  const [manifest, setManifest] = useState<ManifestInfo | null>(null)
  const [installed, setInstalled] = useState<McVersionEntry[]>([])
  const [launchState, setLaunchState] = useState<LaunchState>({ status: 'idle' })
  const [logLines, setLogLines] = useState<string[]>([])
  const [installProgress, setInstallProgress] = useState<Record<string, InstallProgress>>({})
  const [loginModal, setLoginModal] = useState<LoginModalState>('closed')
  const [loginError, setLoginError] = useState<string | null>(null)
  const loginModalRef = useRef<LoginModalState>('closed')

  loginModalRef.current = loginModal

  const refreshSettings = useCallback(async () => {
    setSettings(await api.getSettings())
  }, [])

  const refreshAccounts = useCallback(async () => {
    setAccounts(await api.getAccounts())
  }, [])

  const refreshProfiles = useCallback(async () => {
    setProfiles(await api.getProfiles())
  }, [])

  const refreshInstalled = useCallback(async () => {
    setInstalled(await api.listInstalled())
  }, [])

  const refreshManifest = useCallback(async () => {
    setManifest(await api.manifest())
  }, [])

  // Initial load. Local state (settings, accounts, profiles) is applied as soon
  // as the local IPC calls settle — the remote version manifest is fetched in
  // parallel and may be slow or offline, and must never hide saved accounts or
  // make the launcher look signed out in the meantime.
  useEffect(() => {
    let disposed = false
    const local = Promise.allSettled([
      api.getSettings(),
      api.getProfiles(),
      api.getAccounts(),
      api.getSystemInfo(),
      api.listInstalled()
    ])
    void local.then(([sRes, pRes, aRes, sysRes, iRes]) => {
      if (disposed) return
      const s = sRes.status === 'fulfilled' ? sRes.value : null
      if (s) setSettings(s)
      if (pRes.status === 'fulfilled') setProfiles(pRes.value)
      if (aRes.status === 'fulfilled') {
        const list = aRes.value
        setAccounts(list)
        const active = s && s.activeAccountId ? list.find((a) => a.id === s.activeAccountId) ?? null : null
        setAccount(active)
      }
      if (sysRes.status === 'fulfilled') setSystem(sysRes.value)
      if (iRes.status === 'fulfilled') setInstalled(iRes.value)
      for (const r of [sRes, pRes, aRes, sysRes, iRes]) {
        if (r.status === 'rejected') console.error('initial load failed', r.reason)
      }
    })
    void api
      .manifest()
      .then((m) => {
        if (!disposed) setManifest(m)
      })
      .catch((err) => console.error('manifest load failed', err))
    return () => {
      disposed = true
    }
  }, [])

  // Event subscriptions
  useEffect(() => {
    // Coalesce game output to one React update per animation frame so a burst
    // of log lines can never stall hover/page animations.
    let pendingLogs: string[] = []
    let logFrame = 0
    const flushLogs = (): void => {
      logFrame = 0
      if (pendingLogs.length === 0) return
      const batch = pendingLogs
      pendingLogs = []
      setLogLines((prev) => [...prev, ...batch].slice(-MAX_LOG_LINES))
    }
    const offLog = api.onLaunchLog((line) => {
      pendingLogs.push(line)
      if (!logFrame) logFrame = requestAnimationFrame(flushLogs)
    })
    const offExit = api.onLaunchExit((state) => {
      setLaunchState(state)
      if (state.status === 'starting') {
        pendingLogs = []
        setLogLines([])
      }
    })
    const offInstall = api.onInstallProgress((p) => {
      setInstallProgress((prev) => ({ ...prev, [p.versionId]: p }))
      if (p.stage === 'done') {
        void api.listInstalled().then(setInstalled).catch(() => undefined)
        setTimeout(() => {
          setInstallProgress((prev) => {
            const next = { ...prev }
            delete next[p.versionId]
            return next
          })
        }, 2500)
      }
      if (p.stage === 'error') {
        setTimeout(() => {
          setInstallProgress((prev) => {
            const next = { ...prev }
            delete next[p.versionId]
            return next
          })
        }, 6000)
      }
    })
    const offAuth = api.onAuthEvent((e) => {
      if (e.type === 'success') {
        setAccount(e.data)
        setLoginError(null)
        if (loginModalRef.current !== 'closed') setLoginModal('closed')
        void api.getAccounts().then(setAccounts).catch(() => undefined)
        void api.getSettings().then(setSettings).catch(() => undefined)
      } else if (e.type === 'error') {
        setLoginError(e.message)
        // Only surface errors while the Microsoft sign-in panel is active, so
        // a late event from a cancelled flow never interrupts offline mode.
        if (loginModalRef.current === 'waiting-browser') setLoginModal('error')
      }
    })
    return () => {
      cancelAnimationFrame(logFrame)
      offLog()
      offExit()
      offInstall()
      offAuth()
    }
  }, [])

  const openLogin = useCallback(() => {
    setLoginError(null)
    setLoginModal('waiting-browser')
    api.login().catch((err) => {
      setLoginError(err instanceof Error ? err.message : String(err))
      setLoginModal('error')
    })
  }, [])

  const openOfflineLogin = useCallback(() => {
    // Abort any in-flight Microsoft browser sign-in before switching modes.
    void api.cancelLogin().catch(() => undefined)
    setLoginError(null)
    setLoginModal('offline')
  }, [])

  const closeLogin = useCallback(() => {
    setLoginModal('closed')
    void api.cancelLogin().catch(() => undefined)
  }, [])

  const switchAccount = useCallback(async (id: string) => {
    const next = await api.setActiveAccount(id)
    setAccount(next)
    setSettings(await api.getSettings())
  }, [])

  const removeAccount = useCallback(async (id: string) => {
    await api.logout(id)
    const [s, list] = await Promise.all([api.getSettings(), api.getAccounts()])
    setSettings(s)
    setAccounts(list)
    setAccount(list.find((a) => a.id === s.activeAccountId) ?? null)
  }, [])

  const activeProfile = useMemo(() => {
    if (!settings) return null
    return profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null
  }, [profiles, settings])

  const value: Store = {
    page,
    setPage,
    account,
    accounts,
    profiles,
    activeProfile,
    settings,
    system,
    manifest,
    installed,
    launchState,
    logLines,
    installProgress,
    loginModal,
    loginError,
    openLogin,
    openOfflineLogin,
    closeLogin,
    refreshSettings,
    refreshProfiles,
    refreshInstalled,
    refreshManifest,
    refreshAccounts,
    switchAccount,
    removeAccount,
    setAccount
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
