import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { JeddApi, Unsubscribe } from '@shared/types'

function on<T>(channel: string, cb: (data: T) => void): Unsubscribe {
  const handler = (_e: IpcRendererEvent, data: T): void => cb(data)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: JeddApi = {
  // versions
  manifest: () => ipcRenderer.invoke('versions:manifest'),
  installVersion: (id) => ipcRenderer.invoke('versions:install', id),
  listInstalled: () => ipcRenderer.invoke('versions:list'),
  removeVersion: (id) => ipcRenderer.invoke('versions:remove', id),

  // auth
  login: () => ipcRenderer.invoke('auth:login'),
  reopenLoginBrowser: () => ipcRenderer.invoke('auth:reopen-browser'),
  offlineLogin: (username) => ipcRenderer.invoke('auth:offline-login', username),
  cancelLogin: () => ipcRenderer.invoke('auth:cancel-login'),
  getAccounts: () => ipcRenderer.invoke('auth:accounts'),
  setActiveAccount: (id) => ipcRenderer.invoke('auth:set-active', id),
  logout: (id) => ipcRenderer.invoke('auth:logout', id),

  // profiles
  getProfiles: () => ipcRenderer.invoke('profiles:list'),
  saveProfile: (p) => ipcRenderer.invoke('profiles:save', p),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),

  // settings / system
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  pickJava: () => ipcRenderer.invoke('system:pick-java'),
  pickDir: (title) => ipcRenderer.invoke('system:pick-dir', title),

  // launch
  launch: (profileId) => ipcRenderer.invoke('launch:start', profileId),
  cancelLaunch: () => ipcRenderer.invoke('launch:cancel'),

  // events
  onLaunchLog: (cb) => on('launch:log', cb),
  onLaunchExit: (cb) => on('launch:state', cb),
  onInstallProgress: (cb) => on('install:progress', cb),
  onAuthEvent: (cb) => on('auth:event', cb),
  onMaximized: (cb) => on('win:maximized', cb),

  // window
  win: {
    focus: () => ipcRenderer.invoke('win:focus'),
    minimize: () => ipcRenderer.invoke('win:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('win:maximize-toggle'),
    close: () => ipcRenderer.invoke('win:close')
  }
}

contextBridge.exposeInMainWorld('jedd', api)
