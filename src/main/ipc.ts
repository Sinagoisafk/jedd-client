import { BrowserWindow, dialog, ipcMain } from 'electron'
import type { ProfileInput } from '@shared/types'
import { getManifestInfo, installVersionById, listInstalled, removeVersion } from './services/versions.service'
import {
  startLogin,
  reopenLoginBrowser,
  offlineLogin,
  cancelLogin,
  getAccounts,
  setActiveAccount,
  logout
} from './services/auth.service'
import { focusWindow } from './lib/window'
import { listProfiles, saveProfile, deleteProfile } from './services/profiles.service'
import { getSettings, setSetting } from './services/settings.service'
import { getSystemInfo } from './services/java.service'
import { launchGame, cancelLaunch } from './services/launcher'

const SETTING_KEYS = [
  'javaPath',
  'minRamMb',
  'maxRamMb',
  'gameDir',
  'msClientId',
  'closeAfterLaunch',
  'activeProfileId',
  'activeAccountId'
] as const

function senderWindow(e: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(e.sender)
}

export function registerIpc(): void {
  // ---- versions ----
  ipcMain.handle('versions:manifest', () => getManifestInfo())
  ipcMain.handle('versions:list', () => listInstalled())
  ipcMain.handle('versions:install', (_e, id: unknown) => installVersionById(String(id)))
  ipcMain.handle('versions:remove', (_e, id: unknown) => removeVersion(String(id)))

  // ---- auth ----
  ipcMain.handle('auth:login', () => {
    startLogin()
  })
  ipcMain.handle('auth:reopen-browser', () => reopenLoginBrowser())
  ipcMain.handle('auth:offline-login', (_e, username: unknown) => offlineLogin(String(username ?? '')))
  ipcMain.handle('auth:cancel-login', () => cancelLogin())
  ipcMain.handle('auth:accounts', () => getAccounts())
  ipcMain.handle('auth:set-active', (_e, id: unknown) => setActiveAccount(String(id)))
  ipcMain.handle('auth:logout', (_e, id: unknown) => logout(String(id)))

  // ---- profiles ----
  ipcMain.handle('profiles:list', () => listProfiles())
  ipcMain.handle('profiles:save', (_e, input: unknown) => saveProfile(input as ProfileInput))
  ipcMain.handle('profiles:delete', (_e, id: unknown) => deleteProfile(String(id)))

  // ---- settings / system ----
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_e, key: unknown, value: unknown) => {
    const k = String(key)
    if (!(SETTING_KEYS as readonly string[]).includes(k)) {
      throw new Error(`Unknown setting "${k}"`)
    }
    if (
      value !== null &&
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      throw new Error('Invalid setting value')
    }
    setSetting(k, value)
    return getSettings()
  })
  ipcMain.handle('system:info', () => getSystemInfo())
  ipcMain.handle('system:pick-java', async (e) => {
    const res = await dialog.showOpenDialog(senderWindow(e)!, {
      title: 'Select a Java executable',
      properties: ['openFile'],
      filters: [{ name: 'Java executable', extensions: ['exe'] }]
    })
    return res.canceled ? null : res.filePaths[0] ?? null
  })
  ipcMain.handle('system:pick-dir', async (e, title: unknown) => {
    const res = await dialog.showOpenDialog(senderWindow(e)!, {
      title: String(title ?? 'Select folder'),
      properties: ['openDirectory']
    })
    return res.canceled ? null : res.filePaths[0] ?? null
  })

  // ---- launch ----
  ipcMain.handle('launch:start', (_e, id: unknown) => launchGame(String(id)))
  ipcMain.handle('launch:cancel', () => cancelLaunch())

  // ---- window ----
  ipcMain.handle('win:focus', (e) => focusWindow(senderWindow(e)))
  ipcMain.handle('win:minimize', (e) => senderWindow(e)?.minimize())
  ipcMain.handle('win:maximize-toggle', (e) => {
    const w = senderWindow(e)
    if (!w) return
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
  })
  ipcMain.handle('win:close', (e) => senderWindow(e)?.close())
}
