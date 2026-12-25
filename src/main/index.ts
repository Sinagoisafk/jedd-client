import { app, BrowserWindow, shell } from 'electron'
import path from 'node:path'
import { initDb, closeDb } from './db'
import { registerIpc } from './ipc'
import { focusWindow } from './lib/window'

// Only allow opening allowlisted external URLs in the system browser.
const EXTERNAL_URL = /^https:\/\/(www\.microsoft\.com|login\.live\.com|login\.microsoftonline\.com|learn\.microsoft\.com|minecraft\.net|xbox\.com)\//

let win: BrowserWindow | null = null

function appIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico')
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1120,
    minHeight: 700,
    frame: false,
    show: false,
    backgroundColor: '#060609',
    title: 'JEDD',
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // Keep animations and timers running at full speed even when the window
      // is not the active one, so returning to the launcher never stutters.
      backgroundThrottling: false
    }
  })

  win.once('ready-to-show', () => {
    if (!win) return
    win.show()
    focusWindow(win)
  })
  // Whenever Windows (re)activates the window, make sure key events go straight
  // to the page — not to a stale native focus target.
  win.on('focus', () => {
    if (win && !win.webContents.isFocused()) win.webContents.focus()
  })
  win.on('maximize', () => win?.webContents.send('win:maximized', true))
  win.on('unmaximize', () => win?.webContents.send('win:maximized', false))

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (EXTERNAL_URL.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  win.on('closed', () => {
    win = null
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  // Keep the taskbar/notification identity aligned with the installer's appId.
  if (process.platform === 'win32') app.setAppUserModelId('com.jedd.launcher')

  app.on('second-instance', () => {
    focusWindow(win)
  })

  void app.whenReady().then(() => {
    initDb(path.join(app.getPath('userData'), 'jedd.db'))
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    closeDb()
    app.quit()
  })
}
