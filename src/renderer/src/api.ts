import type { JeddApi } from '@shared/types'

declare global {
  interface Window {
    jedd: JeddApi
  }
}

export const api: JeddApi = window.jedd

export function formatTime(ts: number | null | undefined): string {
  if (!ts) return 'never'
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatMb(mb: number): string {
  if (mb >= 1024) return `${Math.round(mb / 102.4) / 10} GB`
  return `${mb} MB`
}
