import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'

export async function downloadFile(
  url: string,
  dest: string,
  onBytes?: (n: number) => void
): Promise<void> {
  await mkdir(path.dirname(dest), { recursive: true })
  const res = await fetch(url)
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (HTTP ${res.status}): ${path.basename(dest)}`)
  }
  const source = Readable.fromWeb(res.body as unknown as NodeWebReadableStream)
  let count = 0
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      count += chunk.length
      if (onBytes) onBytes(chunk.length)
      cb(null, chunk)
    }
  })
  await pipeline(source, counter, createWriteStream(dest))
}

export async function retry<T>(times: number, fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= times; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      await new Promise((r) => setTimeout(r, 400 * attempt))
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

export async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let i = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (i < items.length) {
      const idx = i++
      await fn(items[idx])
    }
  })
  await Promise.all(workers)
}
