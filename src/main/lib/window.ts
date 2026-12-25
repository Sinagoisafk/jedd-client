import { BrowserWindow } from 'electron'

// Brings the window to the foreground and makes sure keyboard input reaches the
// web page. On Windows a window shown around `ready-to-show` (especially when
// launched from a terminal or another app) can end up visible and clickable
// while the OS has not really activated it: keystrokes vanish until the user
// alt-tabs away and back. Re-asserting focus here fixes that.
export function focusWindow(w: BrowserWindow | null | undefined): void {
  if (!w || w.isDestroyed()) return
  if (w.isMinimized()) w.restore()
  if (!w.isVisible()) w.show()
  if (!w.isFocused()) {
    if (process.platform === 'win32') {
      // Nudging always-on-top forces the shell to hand foreground activation
      // to this window instead of leaving it in the "shown but inactive" state.
      w.setAlwaysOnTop(true)
      w.setAlwaysOnTop(false)
    }
    w.focus()
  }
  if (!w.webContents.isFocused()) w.webContents.focus()
}
