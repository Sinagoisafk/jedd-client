import { BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import extract from 'extract-zip'
import type { InstallProgress } from '@shared/types'
import { downloadFile, mapLimit, retry } from '../../lib/download'
import type { Library, MojangManifestEntry, VersionJson } from './version-json'
import { rulesAllow } from './version-json'

type Stage = InstallProgress['stage']

export interface InstallTask {
  url: string
  dest: string
  size: number
}

function emitProgress(progress: InstallProgress): void {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('install:progress', progress)
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to download ${new URL(url).pathname} (HTTP ${res.status}).`)
  return (await res.json()) as T
}

async function runTasks(
  tasks: InstallTask[],
  versionId: string,
  stage: Stage,
  concurrency = 8
): Promise<void> {
  const total = tasks.reduce((sum, t) => sum + (t.size || 1), 0)
  let done = 0
  let lastEmit = 0
  const onBytes = (n: number) => {
    done += n
    const now = Date.now()
    if (now - lastEmit > 120) {
      lastEmit = now
      emitProgress({ versionId, stage, current: Math.round(done), total: Math.max(1, Math.round(total)) })
    }
  }
  await mapLimit(tasks, concurrency, async (task) => {
    await retry(3, () => downloadFile(task.url, task.dest, task.size > 0 ? onBytes : undefined))
    if (task.size <= 0) {
      // unknown size (e.g. asset objects): count 1 byte-ish per task for progress
      done += 1
    }
  })
  emitProgress({ versionId, stage, current: Math.round(total), total: Math.max(1, Math.round(total)) })
}

function libraryTasks(libs: Library[], libDir: string): InstallTask[] {
  const tasks: InstallTask[] = []
  for (const lib of libs) {
    const artifact = lib.downloads?.artifact
    if (artifact?.url && rulesAllow(lib.rules)) {
      tasks.push({ url: artifact.url, dest: path.join(libDir, artifact.path), size: artifact.size })
    }
  }
  return tasks
}

function nativeZips(libs: Library[], libDir: string): { lib: Library; zipPath: string }[] {
  const out: { lib: Library; zipPath: string }[] = []
  for (const lib of libs) {
    if (!rulesAllow(lib.rules)) continue
    const classifier = lib.natives?.windows
    if (!classifier) continue
    const artifact = lib.downloads?.classifiers?.[classifier]
    if (!artifact?.url) continue
    out.push({ lib, zipPath: path.join(libDir, artifact.path) })
  }
  return out
}

async function extractNatives(
  zipPath: string,
  nativesDir: string,
  excludes: string[]
): Promise<void> {
  await fsp.mkdir(nativesDir, { recursive: true })
  await extract(zipPath, {
    dir: nativesDir,
    onEntry: (entry) => {
      const name = entry.fileName
      if (excludes.some((e) => name.startsWith(e))) {
        // Returning an aborted entry flag is not exposed; delete after extract instead.
      }
    }
  })
  // Remove excluded entries post-extract (e.g. META-INF, signature folders).
  for (const ex of excludes) {
    const target = path.join(nativesDir, ex)
    try {
      await fsp.rm(target, { recursive: true, force: true })
    } catch {
      // ignore
    }
  }
}

export interface InstallContext {
  gameDir: string
  entry: MojangManifestEntry
}

export async function installVersion(ctx: InstallContext): Promise<void> {
  const { gameDir, entry } = ctx
  const id = entry.id
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(id)) throw new Error('Invalid version id.')

  const versionDir = path.join(gameDir, 'versions', id)
  const libDir = path.join(gameDir, 'libraries')
  const assetDir = path.join(gameDir, 'assets')
  const nativesDir = path.join(versionDir, 'natives')

  try {
    // 1) version JSON
    emitProgress({ versionId: id, stage: 'version', current: 0, total: 1 })
    const versionJson = await retry(3, () => fetchJson<VersionJson>(entry.url))
    await fsp.mkdir(versionDir, { recursive: true })
    await fsp.writeFile(
      path.join(versionDir, `${id}.json`),
      JSON.stringify(versionJson, null, 2),
      'utf8'
    )
    emitProgress({ versionId: id, stage: 'version', current: 1, total: 1 })

    // 2) client jar
    const client = versionJson.downloads?.client
    if (!client?.url) throw new Error('Version metadata has no client download.')
    const clientPath = path.join(versionDir, `${id}.jar`)
    await runTasks(
      [{ url: client.url, dest: clientPath, size: client.size }],
      id,
      'client',
      1
    )

    // 3) libraries
    emitProgress({ versionId: id, stage: 'libraries', current: 0, total: 1 })
    const libs = versionJson.libraries ?? []
    await runTasks(libraryTasks(libs, libDir), id, 'libraries')
    const natives = nativeZips(libs, libDir)
    if (natives.length > 0) {
      emitProgress({ versionId: id, stage: 'natives', current: 0, total: natives.length })
      await fsp.rm(nativesDir, { recursive: true, force: true })
      let i = 0
      for (const n of natives) {
        if (!existsSync(n.zipPath)) {
          const artifact = n.lib.downloads?.classifiers?.[n.lib.natives!.windows]
          if (artifact) await downloadFile(artifact.url, n.zipPath)
        }
        await extractNatives(n.zipPath, nativesDir, n.lib.extract?.exclude ?? ['META-INF/'])
        emitProgress({ versionId: id, stage: 'natives', current: ++i, total: natives.length })
      }
    }

    // 4) assets
    const assetIndexInfo = versionJson.assetIndex
    if (assetIndexInfo?.url) {
      emitProgress({ versionId: id, stage: 'assets', current: 0, total: 1 })
      const indexDir = path.join(assetDir, 'indexes')
      await fsp.mkdir(indexDir, { recursive: true })
      const indexDest = path.join(indexDir, `${assetIndexInfo.id}.json`)
      if (!existsSync(indexDest)) {
        await downloadFile(assetIndexInfo.url, indexDest)
      }
      const indexJson = JSON.parse(await fsp.readFile(indexDest, 'utf8')) as {
        objects: Record<string, { hash: string; size: number }>
        virtual?: boolean
        mapToResources?: boolean
      }
      const objectsDir = path.join(assetDir, 'objects')
      const tasks: InstallTask[] = Object.values(indexJson.objects).map((obj) => ({
        url: `https://resources.download.minecraft.net/${obj.hash.slice(0, 2)}/${obj.hash}`,
        dest: path.join(objectsDir, obj.hash.slice(0, 2), obj.hash),
        size: obj.size
      }))
      await runTasks(tasks, id, 'assets')

      // legacy layouts: virtual path or resources mapping
      if (indexJson.virtual) {
        const virtualDir = path.join(assetDir, 'virtual', assetIndexInfo.id)
        for (const [name, obj] of Object.entries(indexJson.objects)) {
          const from = path.join(objectsDir, obj.hash.slice(0, 2), obj.hash)
          const to = path.join(virtualDir, name)
          if (existsSync(from) && !existsSync(to)) {
            await fsp.mkdir(path.dirname(to), { recursive: true })
            await fsp.copyFile(from, to)
          }
        }
      } else if (indexJson.mapToResources) {
        const resDir = path.join(gameDir, 'resources')
        for (const [name, obj] of Object.entries(indexJson.objects)) {
          const from = path.join(objectsDir, obj.hash.slice(0, 2), obj.hash)
          const to = path.join(resDir, name)
          if (existsSync(from) && !existsSync(to)) {
            await fsp.mkdir(path.dirname(to), { recursive: true })
            await fsp.copyFile(from, to)
          }
        }
      }
    }

    emitProgress({ versionId: id, stage: 'done', current: 1, total: 1 })
  } catch (err) {
    emitProgress({
      versionId: id,
      stage: 'error',
      current: 0,
      total: 1,
      message: err instanceof Error ? err.message : String(err)
    })
    throw err
  }
}

export function tempDir(): string {
  return os.tmpdir()
}
