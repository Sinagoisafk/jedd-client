import { spawn, ChildProcess } from 'node:child_process'
import { BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { LaunchState } from '@shared/types'
import { getSettings, setSetting } from './settings.service'
import { getProfile, touchLastPlayed } from './profiles.service'
import { getActiveAccountWithToken } from './auth.service'
import { pickBestJava } from './java.service'
import { resolveGameDir, isValidVersionId } from '../lib/paths'
import { app } from 'electron'
import type { ArgumentValue, VersionJson } from './minecraft/version-json'
import { rulesAllow } from './minecraft/version-json'

let child: ChildProcess | null = null
let running = false

function sendLog(line: string): void {
  const text = line.replace(/\s+$/, '')
  if (!text) return
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('launch:log', text)
  }
}

function sendState(state: LaunchState): void {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('launch:state', state)
  }
}

export function isGameRunning(): boolean {
  return running
}

export function cancelLaunch(): void {
  if (child && child.pid) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { detached: true, stdio: 'ignore' })
    } else {
      child.kill('SIGTERM')
    }
  }
}

async function loadVersionJson(gameDir: string, id: string): Promise<VersionJson> {
  const p = path.join(gameDir, 'versions', id, `${id}.json`)
  const raw = await fsp.readFile(p, 'utf8')
  return JSON.parse(raw) as VersionJson
}

function flattenArgs(list: (string | ArgumentValue)[] | undefined): string[] {
  const out: string[] = []
  for (const item of list ?? []) {
    if (typeof item === 'string') {
      out.push(item)
    } else if (rulesAllow(item.rules)) {
      if (Array.isArray(item.value)) out.push(...item.value)
      else out.push(item.value)
    }
  }
  return out
}

function buildClasspath(gameDir: string, id: string, json: VersionJson): string[] {
  const cp: string[] = []
  for (const lib of json.libraries ?? []) {
    if (!rulesAllow(lib.rules)) continue
    if (lib.natives?.windows) continue // natives jars are extracted, not kept on the classpath
    const artifact = lib.downloads?.artifact
    if (artifact?.path) cp.push(path.join(gameDir, 'libraries', artifact.path))
  }
  cp.push(path.join(gameDir, 'versions', id, `${id}.jar`))
  return cp
}

export interface LaunchPrep {
  javaPath: string
  args: string[]
  cwd: string
}

export async function prepareLaunch(profileId: string): Promise<LaunchPrep> {
  const profile = getProfile(profileId)
  const versionId = profile.versionId
  if (!isValidVersionId(versionId)) throw new Error(`Profile "${profile.name}" has an invalid version.`)

  const settings = getSettings()
  const gameDir =
    profile.gameDir && path.isAbsolute(profile.gameDir)
      ? profile.gameDir
      : resolveGameDir(settings.gameDir)

  const versionJar = path.join(gameDir, 'versions', versionId, `${versionId}.jar`)
  if (!existsSync(versionJar)) {
    throw new Error(`Version "${versionId}" is not installed. Install it from the Versions page first.`)
  }
  const json = await loadVersionJson(gameDir, versionId)
  const nativesDir = path.join(gameDir, 'versions', versionId, 'natives')
  // Legacy versions (< 1.19) extract dedicated natives zips during install.
  // Modern versions ship natives as regular libraries on the classpath and only
  // need the directory to exist for runtime extraction (LWJGL/JNA/Netty).
  const needsLegacyNatives = (json.libraries ?? []).some(
    (lib) => lib.natives?.windows && rulesAllow(lib.rules)
  )
  if (needsLegacyNatives && !existsSync(nativesDir)) {
    throw new Error(`Natives for "${versionId}" are missing. Reinstall the version from the Versions page.`)
  }
  if (!needsLegacyNatives) {
    for (const sub of ['', 'java', 'jna', 'lwjgl', 'netty']) {
      await fsp.mkdir(sub ? path.join(nativesDir, sub) : nativesDir, { recursive: true })
    }
  }

  const javaPath = profile.javaPath || settings.javaPath || (await pickBestJava(json.javaVersion?.majorVersion ?? null))?.path || ''
  if (!javaPath) {
    throw new Error('No Java installation found. Install Java, or set a custom path in Settings.')
  }

  // Authentication
  const { account, accessToken } = await getActiveAccountWithToken()

  // Asset layout
  const assetId = json.assetIndex?.id ?? json.assets ?? 'legacy'
  let assetsRoot = path.join(gameDir, 'assets')
  if (json.assets === 'legacy' || json.assets === 'pre-1.6') {
    assetsRoot = path.join(assetsRoot, 'virtual', assetId)
  }

  const classpath = buildClasspath(gameDir, versionId, json)
  const substitutions: Record<string, string> = {
    '${auth_player_name}': account.name,
    '${version_name}': json.id,
    '${version_type}': json.type ?? 'release',
    '${user_properties}': '{}',
    '${game_directory}': gameDir,
    '${assets_root}': assetsRoot,
    '${assets_index_name}': assetId,
    '${auth_uuid}': account.uuid,
    '${auth_access_token}': accessToken,
    '${auth_xuid}': account.xuid,
    '${clientid}': 'jedd-launcher',
    '${user_type}': account.type === 'offline' ? 'legacy' : 'msa',
    '${auth_session}': `token:${accessToken}:${account.uuid}`,
    '${natives_directory}': nativesDir,
    '${launcher_name}': 'JEDD',
    '${launcher_version}': app.getVersion(),
    '${library_directory}': path.join(gameDir, 'libraries'),
    '${classpath_separator}': path.delimiter,
    '${classpath}': classpath.join(path.delimiter)
  }
  const substitute = (s: string): string =>
    Object.keys(substitutions).reduce((acc, k) => acc.split(k).join(substitutions[k]), s)

  // JVM args
  const memory = [`-Xms${profile.minRamMb}M`, `-Xmx${profile.maxRamMb}M`]
  const userJvmArgs = profile.jvmArgs.split(/\s+/).filter(Boolean)
  let jvm: string[]
  if (json.arguments?.jvm) {
    jvm = flattenArgs(json.arguments.jvm).map(substitute)
  } else {
    jvm = ['-Djava.library.path=' + nativesDir]
  }
  jvm = [...memory, ...userJvmArgs, ...jvm]

  // Game args
  let game: string[]
  if (json.arguments?.game) {
    game = flattenArgs(json.arguments.game).map(substitute)
  } else if (json.minecraftArguments) {
    game = json.minecraftArguments.split(/\s+/).map(substitute)
  } else {
    throw new Error(`Version "${versionId}" has no launch arguments in its metadata.`)
  }

  const args = [...jvm, json.mainClass, ...game]
  return { javaPath, args, cwd: gameDir }
}

// Gives the Minecraft window the JEDD icon in the title bar / taskbar. This is
// purely cosmetic and runs out-of-process (Win32 WM_SETICON via PowerShell) so
// the game's own files are never modified.
function applyGameWindowIcon(pid: number | undefined): void {
  if (process.platform !== 'win32' || !pid) return
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico')
  const script = app.isPackaged
    ? path.join(process.resourcesPath, 'game-icon.ps1')
    : path.join(app.getAppPath(), 'resources', 'game-icon.ps1')
  if (!existsSync(icon) || !existsSync(script)) return
  try {
    // `start` detaches the helper from JEDD so it keeps running (and keeps the
    // icon handles alive) even if the launcher quits right after launch.
    const line =
      `start "" /min powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden ` +
      `-ExecutionPolicy Bypass -File "${script}" -ProcessId ${pid} -IconPath "${icon}"`
    const helper = spawn('cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
      windowsHide: true,
      windowsVerbatimArguments: true,
      stdio: 'ignore'
    })
    helper.on('error', () => undefined)
    helper.unref()
  } catch {
    // Cosmetic only — never block the launch.
  }
}

export async function launchGame(profileId: string): Promise<void> {
  if (running) throw new Error('The game is already running.')

  const settings = getSettings()
  sendState({ status: 'starting' })

  const prep = await prepareLaunch(profileId)
  const profile = getProfile(profileId)
  const json = await loadVersionJson(prep.cwd, profile.versionId)

  sendLog(`[JEDD] Launching ${json.id} — profile "${profile.name}"`)
  sendLog(`[JEDD] Java: ${prep.javaPath}`)

  await fsp.mkdir(prep.cwd, { recursive: true })
  child = spawn(prep.javaPath, prep.args, { cwd: prep.cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  applyGameWindowIcon(child.pid)
  running = true
  touchLastPlayed(profileId)
  setSetting('activeProfileId', profileId)
  sendState({ status: 'running' })

  const pipeLines = (data: Buffer) => {
    for (const line of data.toString('utf8').split(/\r?\n/)) sendLog(line)
  }
  child.stdout?.on('data', pipeLines)
  child.stderr?.on('data', pipeLines)

  child.on('error', (err) => {
    sendLog(`[JEDD] Failed to start the game: ${err.message}`)
    sendState({ status: 'error', message: err.message })
    running = false
    child = null
  })

  child.on('exit', (code) => {
    running = false
    child = null
    sendLog(`[JEDD] Game exited with code ${code ?? 'null'}.`)
    sendState({ status: 'exited', code: code ?? null })
    if (settings.closeAfterLaunch) app.quit()
  })

  // If "close after launch" is on, quit once the game is clearly up and stable.
  if (settings.closeAfterLaunch) {
    setTimeout(() => {
      if (running) app.quit()
    }, 8000)
  }
}
