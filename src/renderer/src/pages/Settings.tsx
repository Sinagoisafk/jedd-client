import { useState } from 'react'
import { ExternalLink, FolderOpen, LogIn, Plus, Trash2 } from 'lucide-react'
import Panel from '../components/Panel'
import { useStore } from '../state/store'
import { api, formatMb } from '../api'
import type { LauncherSettings } from '@shared/types'

const AZURE_HELP_URL =
  'https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app'

export default function Settings() {
  const {
    settings,
    system,
    account,
    accounts,
    refreshSettings,
    openLogin,
    openOfflineLogin,
    profiles,
    switchAccount,
    removeAccount
  } = useStore()
  const [clientId, setClientId] = useState(settings?.msClientId ?? '')
  const [javaPath, setJavaPath] = useState(settings?.javaPath ?? '')
  const [gameDir, setGameDir] = useState(settings?.gameDir ?? '')
  const [flash, setFlash] = useState<string | null>(null)
  // Local draft for the RAM sliders: while dragging, only the UI moves. A single
  // IPC write + refresh happens when the drag/key press ends.
  const [ramDraft, setRamDraft] = useState<{ min: number; max: number } | null>(null)

  if (!settings) {
    return <div className="p-8 text-[12px] italic text-chrome-400">Loading settings…</div>
  }

  const commit = async (patch: Partial<Record<keyof LauncherSettings, string | number | boolean | null>>) => {
    for (const [k, v] of Object.entries(patch)) {
      await api.setSetting(k as keyof LauncherSettings, v)
    }
    await refreshSettings()
    setFlash('Saved')
    setTimeout(() => setFlash(null), 1400)
  }

  const ramMax = system ? Math.max(4096, system.totalMemMb - 1024) : 32768
  const ramMinShown = ramDraft?.min ?? settings.minRamMb
  const ramMaxShown = ramDraft?.max ?? settings.maxRamMb
  const commitRam = async (): Promise<void> => {
    if (!ramDraft) return
    const next = ramDraft
    try {
      await commit({ minRamMb: next.min, maxRamMb: next.max })
    } finally {
      // Only clear our own draft — a newer drag may have started meanwhile.
      setRamDraft((cur) => (cur === next ? null : cur))
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
      {flash && (
        <p className="toast-in fixed right-6 top-14 z-40 rounded-lg border border-white/15 bg-panel2/90 px-3 py-1.5 font-label text-[11px] font-semibold uppercase italic tracking-wider text-chrome-100 backdrop-blur">
          {flash}
        </p>
      )}

      {/* ACCOUNT */}
      <Panel title="Account" className="shrink-0">
        <div className="flex flex-col gap-4">
          {accounts.length === 0 ? (
            <div className="flex items-center justify-between gap-4">
              <p className="text-[12px] text-chrome-300">
                Not signed in. Use Microsoft sign-in, or play offline (cracked) with any username —
                no account or ownership check needed.
              </p>
              <div className="flex shrink-0 gap-2">
                <button onClick={openLogin} className="btn-chrome h-9 px-5 text-sm">
                  <LogIn size={13} /> SIGN IN
                </button>
                <button onClick={openOfflineLogin} className="btn-ghost h-9 px-4 text-sm">
                  PLAY OFFLINE
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <p className="label mb-1.5">Saved accounts — click an account to switch</p>
                <div className="flex flex-col gap-1.5">
                  {accounts.map((acc) => {
                    const active = account?.id === acc.id
                    const select = (): void => {
                      if (active) return
                      void switchAccount(acc.id).catch((err) =>
                        window.alert(err instanceof Error ? err.message : String(err))
                      )
                    }
                    return (
                      <div
                        key={acc.id}
                        role={active ? undefined : 'button'}
                        tabIndex={active ? undefined : 0}
                        aria-label={active ? undefined : `Switch to ${acc.name}`}
                        title={active ? undefined : `Click to switch to ${acc.name}`}
                        onClick={select}
                        onKeyDown={(e) => {
                          if (active) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            select()
                          }
                        }}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors duration-150 ease-out outline-none ${
                          active
                            ? 'border-chrome-300/70 bg-panel2/80'
                            : 'cursor-pointer border-white/10 bg-black/25 hover:border-chrome-400 hover:bg-panel2/70 focus-visible:border-chrome-300'
                        }`}
                      >
                        {acc.type === 'offline' ? (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-line bg-panel2 font-display text-lg leading-none text-chrome-100">
                            {acc.name.slice(0, 1).toUpperCase()}
                          </span>
                        ) : (
                          <img
                            src={`https://mc-heads.net/avatar/${acc.uuid}/36`}
                            alt=""
                            className="h-9 w-9 shrink-0"
                            draggable={false}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 font-label text-[13px] font-semibold italic tracking-wider text-chrome-50">
                            <span className="truncate">{acc.name}</span>
                            {active && <span className="badge shrink-0">ACTIVE</span>}
                            <span
                              className={`badge shrink-0 ${
                                acc.type === 'offline' ? 'border-blood/50 !text-ember' : ''
                              }`}
                            >
                              {acc.type === 'offline' ? 'CRACKED' : 'MICROSOFT'}
                            </span>
                          </p>
                          <p className="truncate font-mono text-[10px] text-chrome-400">{acc.uuid}</p>
                        </div>
                        <button
                          className={`btn-danger flex shrink-0 items-center gap-1.5 ${
                            active ? '' : '!px-2'
                          }`}
                          title={`Remove ${acc.name}`}
                          onClick={async (e) => {
                            e.stopPropagation()
                            if (!window.confirm(`Remove "${acc.name}" from this launcher?`)) return
                            await removeAccount(acc.id)
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <Trash2 size={12} /> {active ? 'REMOVE' : null}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={openOfflineLogin}
                  className="btn-ghost flex h-9 items-center gap-1.5 px-4 text-sm"
                >
                  <Plus size={13} /> ADD OFFLINE ACCOUNT
                </button>
                <button onClick={openLogin} className="btn-ghost flex h-9 items-center gap-1.5 px-4 text-sm">
                  <LogIn size={13} /> ADD MICROSOFT ACCOUNT
                </button>
              </div>
            </>
          )}

          <div>
            <p className="label mb-1.5">Microsoft sign-in app ID (optional override)</p>
            <div className="flex gap-2">
              <input
                className="input-dark font-mono text-[12px]"
                value={clientId}
                placeholder="00000000-0000-0000-0000-000000000000"
                onChange={(e) => setClientId(e.target.value)}
                onBlur={() => {
                  if (clientId !== settings.msClientId) void commit({ msClientId: clientId.trim() })
                }}
              />
              <button
                className="btn-ghost shrink-0 !px-2.5"
                title="How to register an Azure app"
                onClick={() => window.open(AZURE_HELP_URL)}
              >
                <ExternalLink size={13} />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-chrome-400">
              JEDD’s Microsoft app is built in — no setup needed. Only change this if you want to use
              your own Azure app registration (public client with an <span className="font-mono">http://localhost</span> redirect URI).
            </p>
          </div>
        </div>
      </Panel>

      {/* MEMORY */}
      <Panel title="Memory" className="shrink-0">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <p className="label">Minimum</p>
              <span className="font-mono text-[12px] text-chrome-200">{formatMb(ramMinShown)}</span>
            </div>
            <input
              type="range"
              min={512}
              max={ramMax}
              step={512}
              value={Math.min(ramMinShown, ramMax)}
              className="w-full cursor-pointer accent-blood"
              onChange={(e) => {
                const v = Number(e.target.value)
                setRamDraft((cur) => {
                  const base = cur ?? { min: settings.minRamMb, max: settings.maxRamMb }
                  return { min: v, max: Math.max(v, base.max) }
                })
              }}
              onPointerUp={() => void commitRam()}
              onKeyUp={() => void commitRam()}
              onBlur={() => void commitRam()}
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <p className="label">Maximum</p>
              <span className="font-mono text-[12px] text-chrome-200">{formatMb(ramMaxShown)}</span>
            </div>
            <input
              type="range"
              min={512}
              max={ramMax}
              step={512}
              value={Math.min(ramMaxShown, ramMax)}
              className="w-full cursor-pointer accent-blood"
              onChange={(e) => {
                const v = Number(e.target.value)
                setRamDraft((cur) => {
                  const base = cur ?? { min: settings.minRamMb, max: settings.maxRamMb }
                  return { min: Math.min(v, base.min), max: v }
                })
              }}
              onPointerUp={() => void commitRam()}
              onKeyUp={() => void commitRam()}
              onBlur={() => void commitRam()}
            />
          </div>
        </div>
        <p className="mt-2 text-[11px] italic text-chrome-400">
          Defaults for new profiles. System memory: {system ? formatMb(system.totalMemMb) : '…'}
        </p>
      </Panel>

      {/* JAVA */}
      <Panel title="Java" className="shrink-0">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              className={`btn-ghost ${settings.javaPath === '' ? '!border-chrome-200 !text-chrome-50' : ''}`}
              onClick={() => void commit({ javaPath: '' })}
            >
              AUTO-DETECT
            </button>
            {system?.javas.slice(0, 6).map((j) => (
              <button
                key={j.path}
                className={`btn-ghost !justify-start text-left font-mono !text-[11px] ${
                  settings.javaPath === j.path ? '!border-chrome-200 !text-chrome-50' : ''
                }`}
                title={j.path}
                onClick={() => void commit({ javaPath: j.path })}
              >
                Java {j.version ?? '?'}
              </button>
            ))}
            {system && system.javas.length === 0 && (
              <span className="self-center text-[11px] italic text-chrome-400">No Java found on this PC</span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              className="input-dark font-mono text-[12px]"
              value={javaPath}
              placeholder="custom java.exe path (overrides selection above)"
              onChange={(e) => setJavaPath(e.target.value)}
              onBlur={() => {
                if (javaPath !== settings.javaPath) void commit({ javaPath: javaPath.trim() })
              }}
            />
            <button
              className="btn-ghost shrink-0 !px-2.5"
              title="Browse"
              onClick={async () => {
                const java = await api.pickJava()
                if (java) {
                  setJavaPath(java)
                  void commit({ javaPath: java })
                }
              }}
            >
              <FolderOpen size={13} />
            </button>
          </div>
          <p className="text-[11px] italic text-chrome-400">
            Minecraft 1.17+ needs Java 17 or newer; 1.20.5+ needs Java 21. Auto-detect picks the
            right one per version.
          </p>
        </div>
      </Panel>

      {/* GAME DIRECTORY */}
      <Panel title="Game directory" className="shrink-0">
        <div className="flex gap-2">
          <input
            className="input-dark font-mono text-[12px]"
            value={gameDir}
            placeholder="default .minecraft"
            onChange={(e) => setGameDir(e.target.value)}
            onBlur={() => {
              if (gameDir !== settings.gameDir) void commit({ gameDir: gameDir.trim() })
            }}
          />
          <button
            className="btn-ghost shrink-0 !px-2.5"
            title="Browse"
            onClick={async () => {
              const dir = await api.pickDir('Select game directory')
              if (dir) {
                setGameDir(dir)
                void commit({ gameDir: dir })
              }
            }}
          >
            <FolderOpen size={13} />
          </button>
        </div>
        <p className="mt-1.5 text-[11px] italic text-chrome-400">
          Versions, libraries and assets are installed here. Profiles can override it.
        </p>
      </Panel>

      {/* PREFERENCES */}
      <Panel title="Preferences" className="shrink-0">
        <label className="flex cursor-pointer items-center gap-3 text-[12px] text-chrome-200">
          <input
            type="checkbox"
            checked={settings.closeAfterLaunch}
            className="h-4 w-4 accent-blood"
            onChange={(e) => void commit({ closeAfterLaunch: e.target.checked })}
          />
          Close JEDD when the game has launched
        </label>
        <p className="mt-2 text-[11px] italic text-chrome-400">
          Active profile: {profiles.find((p) => p.id === settings.activeProfileId)?.name ?? 'none'}
        </p>
      </Panel>
    </div>
  )
}