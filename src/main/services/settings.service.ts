import { getDb } from '../db'
import { DEFAULT_SETTINGS, LauncherSettings } from '@shared/types'

export function getSettings(): LauncherSettings {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as {
    key: string
    value: string
  }[]
  const map = new Map(rows.map((r) => [r.key, r.value]))
  return {
    javaPath: map.get('javaPath') ?? DEFAULT_SETTINGS.javaPath,
    minRamMb: clampRam(Number(map.get('minRamMb') ?? DEFAULT_SETTINGS.minRamMb), 512),
    maxRamMb: clampRam(Number(map.get('maxRamMb') ?? DEFAULT_SETTINGS.maxRamMb), 4096),
    gameDir: map.get('gameDir') ?? DEFAULT_SETTINGS.gameDir,
    msClientId: (map.get('msClientId') ?? '').trim() || DEFAULT_SETTINGS.msClientId,
    closeAfterLaunch: (map.get('closeAfterLaunch') ?? 'false') === 'true',
    activeProfileId: map.get('activeProfileId') || null,
    activeAccountId: map.get('activeAccountId') || null
  }
}

function clampRam(v: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback
  return Math.min(Math.max(Math.round(v), 512), 65536)
}

export function setSetting(key: string, value: string | number | boolean | null): void {
  const stmt = getDb().prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  )
  if (value === null || value === undefined) {
    getDb().prepare('DELETE FROM settings WHERE key = ?').run(key)
  } else {
    stmt.run(key, String(value))
  }
}

export function getRawSetting(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return row ? row.value : null
}
