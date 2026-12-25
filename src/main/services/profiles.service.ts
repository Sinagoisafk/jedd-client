import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { getDb } from '../db'
import { ProfileConfig, ProfileInput } from '@shared/types'
import { defaultGameDir, isValidVersionId } from '../lib/paths'

interface ProfileRow {
  id: string
  name: string
  version_id: string
  game_dir: string
  java_path: string
  jvm_args: string
  min_ram: number
  max_ram: number
  created_at: number
  last_played: number | null
}

function rowToProfile(r: ProfileRow): ProfileConfig {
  return {
    id: r.id,
    name: r.name,
    versionId: r.version_id,
    gameDir: r.game_dir,
    javaPath: r.java_path,
    jvmArgs: r.jvm_args,
    minRamMb: r.min_ram,
    maxRamMb: r.max_ram,
    createdAt: r.created_at,
    lastPlayed: r.last_played
  }
}

export function listProfiles(): ProfileConfig[] {
  const rows = getDb()
    .prepare('SELECT * FROM profiles ORDER BY created_at DESC')
    .all() as ProfileRow[]
  return rows.map(rowToProfile)
}

export function getProfile(id: string): ProfileConfig {
  const row = getDb().prepare('SELECT * FROM profiles WHERE id = ?').get(id) as
    | ProfileRow
    | undefined
  if (!row) throw new Error(`Profile "${id}" not found`)
  return rowToProfile(row)
}

export function saveProfile(input: ProfileInput): ProfileConfig {
  const name = String(input.name ?? '').trim()
  if (!name) throw new Error('Profile name is required')
  if (name.length > 64) throw new Error('Profile name is too long (max 64 chars)')

  const versionId = String(input.versionId ?? '').trim()
  if (!isValidVersionId(versionId)) throw new Error('Invalid Minecraft version')

  const gameDir =
    input.gameDir && path.isAbsolute(input.gameDir) ? input.gameDir : defaultGameDir()
  const javaPath = input.javaPath ?? ''
  const jvmArgs = String(input.jvmArgs ?? '').slice(0, 1024)

  let minRam = Math.max(512, Math.round(Number(input.minRamMb) || 1024))
  let maxRam = Math.max(512, Math.round(Number(input.maxRamMb) || 4096))
  if (maxRam < minRam) maxRam = minRam
  minRam = Math.min(minRam, 65536)
  maxRam = Math.min(maxRam, 65536)

  const db = getDb()
  const now = Date.now()

  if (input.id) {
    const existing = db.prepare('SELECT id FROM profiles WHERE id = ?').get(input.id)
    if (!existing) throw new Error(`Profile "${input.id}" not found`)
    db.prepare(
      `UPDATE profiles SET name = ?, version_id = ?, game_dir = ?, java_path = ?,
       jvm_args = ?, min_ram = ?, max_ram = ? WHERE id = ?`
    ).run(name, versionId, gameDir, javaPath, jvmArgs, minRam, maxRam, input.id)
    return getProfile(input.id)
  }

  const id = randomUUID()
  db.prepare(
    `INSERT INTO profiles (id, name, version_id, game_dir, java_path, jvm_args,
     min_ram, max_ram, created_at, last_played)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(id, name, versionId, gameDir, javaPath, jvmArgs, minRam, maxRam, now)
  return getProfile(id)
}

export function deleteProfile(id: string): void {
  const db = getDb()
  const res = db.prepare('DELETE FROM profiles WHERE id = ?').run(id)
  if (res.changes === 0) throw new Error(`Profile "${id}" not found`)
}

export function touchLastPlayed(id: string): void {
  getDb().prepare('UPDATE profiles SET last_played = ? WHERE id = ?').run(Date.now(), id)
}
