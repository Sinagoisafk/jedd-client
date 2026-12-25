import { useDeferredValue, useMemo, useState } from 'react'
import { Download, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react'
import Panel from '../components/Panel'
import ProgressBar from '../components/ProgressBar'
import { useStore } from '../state/store'
import { api, formatDate } from '../api'
import type { McVersionEntry, McVersionType } from '@shared/types'

type Tab = 'releases' | 'snapshots' | 'installed'

const TABS: { id: Tab; label: string }[] = [
  { id: 'releases', label: 'RELEASES' },
  { id: 'snapshots', label: 'SNAPSHOTS' },
  { id: 'installed', label: 'INSTALLED' }
]

export default function Versions() {
  const { manifest, installed, installProgress, refreshManifest, refreshInstalled } = useStore()
  const [tab, setTab] = useState<Tab>('releases')
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Keep keystrokes instantly responsive; the (up to 250-row) list catches up
  // in the same frame or the next one.
  const deferredQuery = useDeferredValue(query)

  const rows = useMemo(() => {
    let list: McVersionEntry[]
    if (tab === 'installed') {
      list = installed
    } else if (!manifest) {
      list = []
    } else {
      const type: McVersionType | null = tab === 'releases' ? 'release' : 'snapshot'
      list = manifest.versions.filter((v) => v.type === type)
    }
    const q = deferredQuery.trim().toLowerCase()
    if (q) list = list.filter((v) => v.id.toLowerCase().includes(q))
    return list.slice(0, 250)
  }, [tab, manifest, installed, deferredQuery])

  const install = async (id: string) => {
    setError(null)
    setBusy(true)
    try {
      await api.installVersion(id)
      await Promise.all([refreshManifest(), refreshInstalled()])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string) => {
    if (!window.confirm(`Remove ${id}? This deletes its files from disk.`)) return
    setError(null)
    try {
      await api.removeVersion(id)
      await Promise.all([refreshManifest(), refreshInstalled()])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 p-5">
      <Panel title="Versions" className="min-h-0 flex-1" bodyClassName="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-white/10 bg-black/30">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-1.5 font-label text-[12px] font-semibold italic tracking-wider transition-colors duration-100 ease-out ${
                  tab === t.id ? 'chrome-fill text-void' : 'text-chrome-400 hover:text-chrome-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-chrome-500" />
            <input
              className="input-dark !py-1.5 pl-8"
              placeholder="Search version id…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            className="btn-ghost flex items-center gap-1.5"
            onClick={() => {
              void refreshManifest()
              void refreshInstalled()
            }}
          >
            <RotateCcw size={12} /> REFRESH
          </button>
        </div>

        {error && (
          <p className="border border-blood/40 bg-blood/10 px-3 py-2 text-[12px] leading-relaxed text-ember">
            {error}
          </p>
        )}

        {!manifest && tab !== 'installed' ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-[12px] text-chrome-400">
              Could not load the Mojang version manifest — check your internet connection.
            </p>
            <button className="btn-ghost" onClick={() => void refreshManifest()}>
              <RefreshCw size={12} /> RETRY
            </button>
          </div>
        ) : (
          <div key={tab} className="pane-in min-h-0 flex-1 overflow-y-auto">
            <table className="w-full border-collapse">
              <tbody>
                {rows.map((v) => {
                  const prog = installProgress[v.id]
                  return (
                    <tr
                      key={v.id}
                      className="group border-b border-line/50 transition-colors duration-100 ease-out hover:bg-white/[0.025]"
                    >
                      <td className="py-2 pl-2 font-mono text-[12px] text-chrome-100">{v.id}</td>
                      <td className="py-2">
                        <span
                          className={`badge ${
                            v.type === 'snapshot' ? '!border-cobalt/50 !text-cobalt' : ''
                          } ${v.type === 'release' ? '!border-blood/50 !text-ember' : ''}`}
                        >
                          {v.type}
                        </span>
                      </td>
                      <td className="hidden py-2 text-[11px] text-chrome-400 md:table-cell">
                        {v.releaseTime ? formatDate(v.releaseTime) : ''}
                      </td>
                      <td className="w-[280px] py-2 pr-2">
                        {prog ? (
                          <div className="pane-in">
                            {prog.stage === 'error' ? (
                              <span className="text-[11px] italic text-blood">
                                {prog.message ?? 'failed'}
                              </span>
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                <ProgressBar current={prog.current} total={prog.total} />
                                <span className="font-mono text-[10px] uppercase text-chrome-400">
                                  {prog.stage}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="pane-in flex justify-end gap-2">
                            {v.installed ? (
                              <button
                                className="btn-danger flex items-center gap-1"
                                onClick={() => void remove(v.id)}
                              >
                                <Trash2 size={12} /> REMOVE
                              </button>
                            ) : (
                              <button
                                disabled={busy}
                                className="btn-ghost flex items-center gap-1.5 hover:!border-chrome-200"
                                onClick={() => void install(v.id)}
                              >
                                <Download size={12} /> INSTALL
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="py-8 text-center text-[12px] italic text-chrome-500">
                {tab === 'installed' ? 'Nothing installed yet.' : 'No versions match that search.'}
              </p>
            )}
            {rows.length >= 250 && (
              <p className="py-3 text-center text-[11px] italic text-chrome-500">
                Showing the first 250 — search to narrow down.
              </p>
            )}
          </div>
        )}
      </Panel>
    </div>
  )
}