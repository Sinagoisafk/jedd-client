import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { JavaInfo, SystemInfo } from '@shared/types'

const exec = promisify(execFile)

async function javaMajorVersion(javaPath: string): Promise<number | null> {
  try {
    const { stdout, stderr } = await exec(javaPath, ['-version'], { timeout: 10000 })
    const out = `${stdout}\n${stderr}`
    const m = out.match(/version "(\d+)(?:\.(\d+))?[._"]/)
    if (!m) return null
    // Java 8 and older report as "1.8.0_292"
    if (m[1] === '1') return parseInt(m[2] ?? '8', 10)
    return parseInt(m[1], 10)
  } catch {
    return null
  }
}

async function isExecutable(p: string): Promise<boolean> {
  try {
    await fsp.access(p, fsp.constants.X_OK)
    return true
  } catch {
    return false
  }
}

async function fromPathVariable(): Promise<string[]> {
  try {
    const { stdout } = await exec('where', ['java'], { timeout: 5000 })
    return stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

async function fromCommonFolders(): Promise<string[]> {
  const out: string[] = []
  const roots: string[] = []
  const pf = process.env.ProgramFiles
  const pf86 = process.env['ProgramFiles(x86)']
  if (pf) {
    roots.push(
      path.join(pf, 'Java'),
      path.join(pf, 'Eclipse Adoptium'),
      path.join(pf, 'Microsoft'),
      path.join(pf, 'Zulu'),
      path.join(pf, 'BellSoft')
    )
  }
  const local = process.env.LOCALAPPDATA
  if (local) {
    const localPrograms = path.join(local, 'Programs')
    roots.push(
      path.join(localPrograms, 'Java'),
      path.join(localPrograms, 'Eclipse Adoptium'),
      path.join(localPrograms, 'Microsoft'),
      path.join(localPrograms, 'Zulu'),
      path.join(localPrograms, 'BellSoft')
    )
  }
  if (pf86) roots.push(path.join(pf86, 'Java'))
  for (const root of roots) {
    try {
      const dirs = await fsp.readdir(root, { withFileTypes: true })
      for (const d of dirs) {
        if (d.isDirectory()) out.push(path.join(root, d.name, 'bin', 'java.exe'))
      }
    } catch {
      // folder not present
    }
  }
  return out
}

export async function detectJavas(): Promise<JavaInfo[]> {
  const raw = [...new Set([...(await fromPathVariable()), ...(await fromCommonFolders())])]
  const checked = await Promise.all(
    raw.map(async (p) => {
      if (!(await isExecutable(p))) return null
      return { path: p, version: await javaMajorVersion(p) }
    })
  )
  const seen = new Set<string>()
  return checked.filter((j): j is JavaInfo => {
    if (!j || j.version === null) return false
    const key = path.resolve(j.path).toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Best java for a required major version: exact match first, then the closest
// newer install, otherwise the newest available.
export async function pickBestJava(requiredMajor: number | null): Promise<JavaInfo | null> {
  const javas = await detectJavas()
  if (javas.length === 0) return null
  if (requiredMajor !== null) {
    const exact = javas.filter((j) => j.version === requiredMajor)
    if (exact.length > 0) return exact[0]
    const newer = javas
      .filter((j) => (j.version ?? 0) > requiredMajor)
      .sort((a, b) => (a.version ?? 0) - (b.version ?? 0))
    if (newer.length > 0) return newer[0]
  }
  return javas.sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
}

export async function getSystemInfo(): Promise<SystemInfo> {
  return {
    totalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
    javas: await detectJavas(),
    platform: process.platform
  }
}
