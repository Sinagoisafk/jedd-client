import { app } from 'electron'
import path from 'node:path'

export function defaultGameDir(): string {
  return path.join(app.getPath('appData'), '.minecraft')
}

export function resolveGameDir(gameDir: string | undefined | null): string {
  if (gameDir && path.isAbsolute(gameDir)) return gameDir
  return defaultGameDir()
}

// Version ids end up in filesystem paths — only allow safe characters.
export function isValidVersionId(id: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(id)
}
