import { useEffect, useState } from 'react'
import type { InstallProgress, LaunchState } from '@shared/types'
import { useStore } from '../state/store'
import { api, formatDate } from '../api'
import ActiveProfileCard from '../components/dashboard/ActiveProfileCard'
import LaunchCard from '../components/dashboard/LaunchCard'
import LatestReleaseCard, { type LatestState } from '../components/dashboard/LatestReleaseCard'
import InstalledVersionsCard from '../components/dashboard/InstalledVersionsCard'
import OfflineAccountsCard from '../components/dashboard/OfflineAccountsCard'

type InstallStage = Exclude<InstallProgress['stage'], 'done' | 'error'>

const MANIFEST_RETRY_TIMEOUT_MS = 10000

// Survives Dashboard unmount/remount (page switches) so a launch that rejected
// after the main process emitted "starting" is still shown as failed when the
// store's launch status is stuck on "starting".
let pendingLaunchFailure: string | null = null

// Weighted overall progress across the installer's sequential stages so the
// dashboard bar advances smoothly (each stage starts where the previous ended).
const STAGE_META: Record<InstallStage, { start: number; weight: number; label: string }> = {
  version: { start: 0, weight: 0.03, label: 'Resolving version files…' },
  client: { start: 0.03, weight: 0.27, label: 'Downloading client…' },
  libraries: { start: 0.3, weight: 0.25, label: 'Downloading libraries…' },
  natives: { start: 0.55, weight: 0.05, label: 'Extracting natives…' },
  assets: { start: 0.6, weight: 0.4, label: 'Downloading assets…' }
}

function installPercent(p: InstallProgress): number {
  if (p.stage === 'done') return 100
  if (p.stage === 'error') return 0
  const meta = STAGE_META[p.stage]
  const fraction = p.total > 0 ? Math.max(0, Math.min(1, p.current / p.total)) : 0
  return Math.min(100, Math.max(0, (meta.start + meta.weight * fraction) * 100))
}

function installStageLabel(p: InstallProgress): string {
  if (p.stage === 'done') return 'Finalizing installation…'
  if (p.stage === 'error') return 'Installation failed'
  return STAGE_META[p.stage].label
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export default function Dashboard() {
  const {
    account,
    accounts,
    activeProfile,
    profiles,
    system,
    launchState,
    installed,
    manifest,
    installProgress,
    refreshSettings,
    refreshProfiles,
    refreshInstalled,
    refreshManifest,
    refreshAccounts,
    setAccount,
    setPage,
    openLogin,
    openOfflineLogin,
    switchAccount,
    removeAccount
  } = useStore()

  const [error, setError] = useState<string | null>(null)
  const [launchFailure, setLaunchFailure] = useState<string | null>(pendingLaunchFailure)
  const [installError, setInstallError] = useState<string | null>(null)
  const [installBusy, setInstallBusy] = useState(false)
  const [manifestBusy, setManifestBusy] = useState(false)
  const [manifestError, setManifestError] = useState<string | null>(null)
  const [manifestTimedOut, setManifestTimedOut] = useState(false)

  const trackLaunchFailure = (message: string | null) => {
    pendingLaunchFailure = message
    setLaunchFailure(message)
  }

  // The main process emits "starting" before preparing the launch; if that
  // preparation rejects, the stored state can stay on "starting" even though
  // no game will start. Surface the rejected launch as an error instead of a
  // permanent STARTING screen.
  useEffect(() => {
    if (launchState.status !== 'starting') {
      pendingLaunchFailure = null
      setLaunchFailure(null)
    }
  }, [launchState.status])

  useEffect(() => {
    if (launchState.status === 'running') {
      // The backend records lastPlayed when the game starts.
      void refreshProfiles().catch(() => undefined)
    }
  }, [launchState.status, refreshProfiles])

  useEffect(() => {
    if (manifest) {
      setManifestTimedOut(false)
      setManifestError(null)
      return
    }
    if (manifestTimedOut) return
    const id = window.setTimeout(() => setManifestTimedOut(true), 4000)
    return () => window.clearTimeout(id)
  }, [manifest, manifestTimedOut])

  const setProfile = (id: string) => {
    setError(null)
    void api
      .setSetting('activeProfileId', id)
      .then(() => refreshSettings())
      .catch((err) => setError(errorMessage(err)))
  }

  const useAccount = (id: string) => {
    setError(null)
    if (id === account?.id) return
    void switchAccount(id).catch((err) => setError(errorMessage(err)))
  }

  const launch = async () => {
    if (!activeProfile) return
    setError(null)
    trackLaunchFailure(null)
    try {
      await api.launch(activeProfile.id)
    } catch (err) {
      const message = errorMessage(err)
      setError(message)
      trackLaunchFailure(message)
    }
  }

  const stop = () => {
    setError(null)
    void api.cancelLaunch().catch((err) => setError(errorMessage(err)))
  }

  const selectInstalledVersion = async (id: string) => {
    if (!activeProfile || activeProfile.versionId === id) return
    setError(null)
    try {
      await api.saveProfile({
        id: activeProfile.id,
        name: activeProfile.name,
        versionId: id,
        gameDir: activeProfile.gameDir,
        javaPath: activeProfile.javaPath,
        jvmArgs: activeProfile.jvmArgs,
        minRamMb: activeProfile.minRamMb,
        maxRamMb: activeProfile.maxRamMb
      })
      await refreshProfiles()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const latestVersion = manifest?.latestRelease ?? null
  const latestEntry =
    manifest && latestVersion ? manifest.versions.find((v) => v.id === latestVersion) : undefined
  const latestProgress = latestVersion ? installProgress[latestVersion] : undefined
  const latestInstalled = !!latestVersion && installed.some((v) => v.id === latestVersion)

  // A failure message belongs to the release it was raised for.
  useEffect(() => {
    setInstallError(null)
  }, [latestVersion])

  const installLatest = async () => {
    if (!latestVersion || installBusy) return
    setInstallError(null)
    setInstallBusy(true)
    let installedOk = false
    try {
      await api.installVersion(latestVersion)
      installedOk = true
    } catch (err) {
      setInstallError(errorMessage(err))
    } finally {
      setInstallBusy(false)
    }
    if (installedOk) {
      // Refreshing is best-effort: an install that succeeded must never be
      // reported as failed just because a follow-up list/manifest call failed.
      await Promise.allSettled([refreshManifest(), refreshInstalled()])
    }
  }

  const retryManifest = async () => {
    if (manifestBusy) return
    setManifestBusy(true)
    setManifestError(null)
    setManifestTimedOut(false)
    let timeoutId = 0
    try {
      await Promise.race([
        refreshManifest(),
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () =>
              reject(
                new Error(
                  'Could not reach the Mojang version manifest. Check your connection.'
                )
              ),
            MANIFEST_RETRY_TIMEOUT_MS
          )
        })
      ])
    } catch (err) {
      setManifestError(errorMessage(err))
    } finally {
      window.clearTimeout(timeoutId)
      setManifestBusy(false)
    }
  }

  const retryLatest = () => {
    if (!manifest || !latestVersion) {
      void retryManifest()
      return
    }
    void installLatest()
  }

  const addOfflineAccount = async (name: string): Promise<string | null> => {
    try {
      const acc = await api.offlineLogin(name)
      setAccount(acc)
      // The account exists now; a failed refresh should not look like a
      // failed creation. The local list catches up on the next refresh.
      await Promise.allSettled([refreshSettings(), refreshAccounts()])
      return null
    } catch (err) {
      return errorMessage(err)
    }
  }

  // Deleting the active offline account hands off to the next saved offline
  // account; with none left the signed-out / empty state is shown.
  const deleteOfflineAccount = async (id: string): Promise<string | null> => {
    const next =
      accounts.find((a) => a.id !== id && a.type === 'offline') ?? null
    try {
      await removeAccount(id)
      if (account?.id === id && next) await switchAccount(next.id)
      return null
    } catch (err) {
      return errorMessage(err)
    }
  }

  const latestReleaseDate = latestEntry ? formatDate(latestEntry.releaseTime) : ''
  let latestState: LatestState
  let latestPct = 0
  let latestStageLabel: string | undefined
  let latestErrorMessage: string | null = null

  if (!manifest) {
    const loading = manifestBusy || (!manifestError && !manifestTimedOut)
    latestState = loading ? 'loading' : 'error'
    latestErrorMessage =
      manifestError ?? 'Could not reach the Mojang version manifest. Check your connection.'
  } else if (!latestVersion) {
    latestState = manifestBusy ? 'loading' : 'error'
    latestErrorMessage =
      manifestError ?? 'No latest release was found in the version manifest. Try again.'
  } else {
    const liveProgress =
      latestProgress && latestProgress.stage !== 'error' ? latestProgress : undefined
    const installFailed = latestProgress?.stage === 'error'
    if (installBusy || liveProgress) {
      latestState = 'installing'
      if (liveProgress) {
        latestPct = installPercent(liveProgress)
        latestStageLabel = installStageLabel(liveProgress)
      } else {
        latestPct = 0
        latestStageLabel = 'Resolving version files…'
      }
    } else if (installError || installFailed) {
      latestState = 'error'
      latestErrorMessage = installError ?? latestProgress?.message ?? 'Installation failed.'
    } else if (latestInstalled) {
      latestState = 'installed'
    } else {
      latestState = 'not-installed'
    }
  }

  const javaLabel = activeProfile?.javaPath
    ? activeProfile.javaPath.split(/[\\/]/).pop() ?? activeProfile.javaPath
    : system && system.javas.length > 0
      ? `Auto (${system.javas.length} found)`
      : 'Not found'

  const offlineAccounts = accounts.filter((a) => a.type === 'offline')
  const activeOfflineId = account?.type === 'offline' ? account.id : null
  const launchDisplayState: LaunchState =
    launchFailure && launchState.status === 'starting'
      ? { status: 'error', message: launchFailure }
      : launchState

  return (
    <div className="jd-stage relative z-10 h-full overflow-y-auto p-5">
      <div className="jd-dashboard">
        <div className="jd-dashboard-grid">
          <ActiveProfileCard
            profiles={profiles}
            activeProfile={activeProfile}
            javaLabel={javaLabel}
            onSelectProfile={setProfile}
            onManage={() => setPage('profiles')}
          />
          <LatestReleaseCard
            version={latestVersion ?? '—'}
            releaseDate={latestReleaseDate}
            state={latestState}
            progress={latestPct}
            stageLabel={latestStageLabel}
            error={latestErrorMessage}
            onInstall={() => void installLatest()}
            onRetry={retryLatest}
          />
          <LaunchCard
            activeProfile={activeProfile}
            account={account}
            accounts={accounts}
            launchState={launchDisplayState}
            error={error}
            onLaunch={() => void launch()}
            onCancel={stop}
            onSelectAccount={useAccount}
            onAddAccount={openOfflineLogin}
            onOpenLogin={openLogin}
            onPlayOffline={openOfflineLogin}
          />
          <InstalledVersionsCard
            installed={installed}
            selectedVersionId={activeProfile?.versionId ?? null}
            onSelect={(id) => void selectInstalledVersion(id)}
            onBrowse={() => setPage('versions')}
          />
        </div>

        <OfflineAccountsCard
          accounts={offlineAccounts}
          selectedAccountId={activeOfflineId}
          onSelectAccount={useAccount}
          onAddAccount={addOfflineAccount}
          onDeleteAccount={deleteOfflineAccount}
        />
      </div>
    </div>
  )
}
