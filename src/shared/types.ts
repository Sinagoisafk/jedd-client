// Shared types between main, preload and renderer.

export type McVersionType = 'release' | 'snapshot' | 'old_beta' | 'old_alpha'

export interface McVersionEntry {
  id: string
  type: McVersionType
  releaseTime: string
  url?: string
  installed: boolean
}

export interface ManifestInfo {
  latestRelease: string
  latestSnapshot: string
  versions: McVersionEntry[]
}

export interface InstallProgress {
  versionId: string
  stage: 'version' | 'client' | 'libraries' | 'natives' | 'assets' | 'done' | 'error'
  current: number
  total: number
  message?: string
}

export type AccountType = 'msa' | 'offline'

export interface AccountInfo {
  id: string
  name: string
  uuid: string
  xuid: string
  type: AccountType
}

export type AuthEvent =
  | { type: 'success'; data: AccountInfo }
  | { type: 'error'; message: string }

export interface ProfileConfig {
  id: string
  name: string
  versionId: string
  gameDir: string
  javaPath: string
  jvmArgs: string
  minRamMb: number
  maxRamMb: number
  createdAt: number
  lastPlayed: number | null
}

export interface ProfileInput {
  id?: string
  name: string
  versionId: string
  gameDir?: string
  javaPath?: string
  jvmArgs?: string
  minRamMb: number
  maxRamMb: number
}

export interface LauncherSettings {
  javaPath: string
  minRamMb: number
  maxRamMb: number
  gameDir: string
  msClientId: string
  closeAfterLaunch: boolean
  activeProfileId: string | null
  activeAccountId: string | null
}

export interface JavaInfo {
  path: string
  version: number | null
}

export interface SystemInfo {
  totalMemMb: number
  javas: JavaInfo[]
  platform: string
}

export interface LaunchState {
  status: 'idle' | 'starting' | 'running' | 'exited' | 'error'
  message?: string
  code?: number | null
}

export interface Unsubscribe {
  (): void
}

// The complete bridge API exposed to the renderer through the preload script.
export interface JeddApi {
  // Versions
  manifest(): Promise<ManifestInfo>
  installVersion(id: string): Promise<void>
  listInstalled(): Promise<McVersionEntry[]>
  removeVersion(id: string): Promise<void>

  // Auth
  login(): Promise<void>
  reopenLoginBrowser(): Promise<void>
  offlineLogin(username: string): Promise<AccountInfo>
  cancelLogin(): Promise<void>
  getAccounts(): Promise<AccountInfo[]>
  setActiveAccount(id: string): Promise<AccountInfo>
  logout(id: string): Promise<void>

  // Profiles
  getProfiles(): Promise<ProfileConfig[]>
  saveProfile(p: ProfileInput): Promise<ProfileConfig>
  deleteProfile(id: string): Promise<void>

  // Settings / system
  getSettings(): Promise<LauncherSettings>
  setSetting(key: keyof LauncherSettings, value: string | number | boolean | null): Promise<LauncherSettings>
  getSystemInfo(): Promise<SystemInfo>
  pickJava(): Promise<string | null>
  pickDir(title: string): Promise<string | null>

  // Launch
  launch(profileId: string): Promise<void>
  cancelLaunch(): Promise<void>

  // Events
  onLaunchLog(cb: (line: string) => void): Unsubscribe
  onLaunchExit(cb: (state: LaunchState) => void): Unsubscribe
  onInstallProgress(cb: (p: InstallProgress) => void): Unsubscribe
  onAuthEvent(cb: (e: AuthEvent) => void): Unsubscribe
  onMaximized(cb: (max: boolean) => void): Unsubscribe

  // Window controls
  win: {
    focus(): Promise<void>
    minimize(): void
    maximizeToggle(): void
    close(): void
  }
}

export const DEFAULT_SETTINGS: LauncherSettings = {
  javaPath: '',
  minRamMb: 1024,
  maxRamMb: 4096,
  gameDir: '',
  msClientId: '8cb8c0a4-6b9c-4eea-aff5-bc2acccdb18b',
  closeAfterLaunch: false,
  activeProfileId: null,
  activeAccountId: null
}
