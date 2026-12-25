import { existsSync } from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { McVersionEntry, ManifestInfo, McVersionType } from '@shared/types'
import { getDb } from '../db'
import { getSettings } from './settings.service'
import { resolveGameDir, isValidVersionId } from '../lib/paths'
import { installVersion } from './minecraft/installer'
import type { MojangManifest } from './minecraft/version-json'

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

const MANIFEST_TTL = 5 * 60 * 1000
let manifestCache: { data: MojangManifest; at: number } | null = null

async function fetchManifest(): Promise<MojangManifest> {
  if (manifestCache && Date.now() - manifestCache.at < MANIFEST_TTL) return manifestCache.data
  const res = await fetch(MANIFEST_URL)
  if (!res.ok) throw new Error(`Failed to load the version manifest (HTTP ${res.status}).`)
  const data = (await res.json()) as MojangManifest
  manifestCache = { data, at: Date.now() }
  return data
}

function versionDir(gameDir: string, id: string): string {
  return path.join(gameDir, 'versions', id)
}

export async function getManifestInfo(): Promise<ManifestInfo> {
  const manifest = await fetchManifest()
  const installedIds = new Set(
    (getDb().prepare('SELECT id FROM installed_versions').all() as { id: string }[]).map((r) => r.id)
  )
  return {
    latestRelease: manifest.latest.release,
    latestSnapshot: manifest.latest.snapshot,
    versions: manifest.versions.map((v) => ({
      id: v.id,
      type: v.type as McVersionType,
      releaseTime: v.releaseTime,
      url: v.url,
      installed: installedIds.has(v.id)
    }))
  }
}

export async function listInstalled(): Promise<McVersionEntry[]> {
  const settings = getSettings()
  const gameDir = resolveGameDir(settings.gameDir)
  const rows = getDb()
    .prepare('SELECT id, type, release_time, installed_at FROM installed_versions ORDER BY installed_at DESC')
    .all() as { id: string; type: string; release_time: string; installed_at: number }[]
  return rows
    .filter((r) => existsSync(path.join(versionDir(gameDir, r.id), `${r.id}.jar`)))
    .map((r) => ({
      id: r.id,
      type: r.type as McVersionType,
      releaseTime: r.release_time,
      installed: true
    }))
}

export async function installVersionById(id: string): Promise<void> {
  if (!isValidVersionId(id)) throw new Error('Invalid version id.')
  const manifest = await fetchManifest()
  const entry = manifest.versions.find((v) => v.id === id)
  if (!entry) throw new Error(`Version "${id}" was not found in the Mojang manifest.`)

  const settings = getSettings()
  const gameDir = resolveGameDir(settings.gameDir)
  await installVersion({ gameDir, entry })

  getDb()
    .prepare(
      `INSERT INTO installed_versions (id, type, release_time, installed_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET installed_at = excluded.installed_at`
    )
    .run(id, entry.type, entry.releaseTime, Date.now())
}

export async function removeVersion(id: string): Promise<void> {
  if (!isValidVersionId(id)) throw new Error('Invalid version id.')
  const settings = getSettings()
  const gameDir = resolveGameDir(settings.gameDir)
  await fsp.rm(versionDir(gameDir, id), { recursive: true, force: true })
  getDb().prepare('DELETE FROM installed_versions WHERE id = ?').run(id)
}
