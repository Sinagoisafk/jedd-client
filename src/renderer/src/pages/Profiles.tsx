import { useState } from 'react'
import { FolderOpen, Plus, Save, Trash2 } from 'lucide-react'
import Panel from '../components/Panel'
import StarMark from '../components/StarMark'
import { useStore } from '../state/store'
import { api, formatMb, formatTime } from '../api'
import type { ProfileConfig } from '@shared/types'

interface EditorState {
  id?: string
  name: string
  versionId: string
  gameDir: string
  javaPath: string
  jvmArgs: string
  minRamMb: number
  maxRamMb: number
}

const emptyEditor = (): EditorState => ({
  name: '',
  versionId: '',
  gameDir: '',
  javaPath: '',
  jvmArgs: '',
  minRamMb: 1024,
  maxRamMb: 4096
})

export default function Profiles() {
  const { profiles, installed, manifest, system, settings, refreshProfiles, refreshSettings } = useStore()
  const [editing, setEditing] = useState<EditorState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState(false)

  const openFor = (p: ProfileConfig) =>
    setEditing({
      id: p.id,
      name: p.name,
      versionId: p.versionId,
      gameDir: p.gameDir,
      javaPath: p.javaPath,
      jvmArgs: p.jvmArgs,
      minRamMb: p.minRamMb,
      maxRamMb: p.maxRamMb
    })

  const patch = (partial: Partial<EditorState>) =>
    setEditing((prev) => (prev ? { ...prev, ...partial } : prev))

  const save = async () => {
    if (!editing) return
    setError(null)
    try {
      await api.saveProfile(editing)
      await refreshProfiles()
      await refreshSettings()
      setSavedFlash(true)
      setTimeout(() => setSavedFlash(false), 1600)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const remove = async (p: ProfileConfig) => {
    if (!window.confirm(`Delete profile "${p.name}"?`)) return
    setError(null)
    try {
      await api.deleteProfile(p.id)
      if (editing?.id === p.id) setEditing(null)
      await refreshProfiles()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const ramMax = system ? Math.max(2048, system.totalMemMb - 1024) : 32768

  const versionOptions = () => {
    const known = new Set<string>()
    for (const v of installed) known.add(v.id)
    const extras: string[] = []
    const editingId = editing?.versionId
    if (editingId && !known.has(editingId)) extras.push(editingId)
    const releases = (manifest?.versions ?? []).filter((v) => v.type === 'release').slice(0, 80)
    const snapshots = (manifest?.versions ?? []).filter((v) => v.type === 'snapshot').slice(0, 12)
    return { knownIds: [...known], extras, releases, snapshots }
  }
  const opts = versionOptions()

  return (
    <div className="grid h-full grid-cols-12 gap-4 p-5">
      {/* list */}
      <div className="col-span-4 flex min-h-0 flex-col">
        <Panel
          title="Profiles"
          className="min-h-0 flex-1"
          bodyClassName="p-0"
          right={
            <button className="btn-ghost flex items-center gap-1 !px-2 !py-1" onClick={() => setEditing(emptyEditor())}>
              <Plus size={12} /> NEW
            </button>
          }
        >
          <div className="h-full overflow-y-auto">
            {profiles.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <StarMark size={22} />
                <p className="label">No profiles</p>
                <p className="text-[11px] italic text-chrome-500">Create one to pick a version and launch.</p>
              </div>
            ) : (
              profiles.map((p) => {
                const active = settings?.activeProfileId === p.id
                return (
                  <button
                    key={p.id}
                    onClick={() => openFor(p)}
                    className={`group block w-full border-b border-line/50 px-4 py-3 text-left transition-colors duration-100 ease-out hover:bg-white/[0.03] ${
                      editing?.id === p.id ? 'flame-edge bg-panel2' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-display text-[15px] tracking-wide text-chrome-100">
                        {p.name}
                      </span>
                      {active && <span className="badge !border-blood/60 !text-ember">ACTIVE</span>}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-chrome-400">
                      <span className="font-mono">{p.versionId}</span>
                      <span>·</span>
                      <span>{formatMb(p.maxRamMb)}</span>
                      <span>·</span>
                      <span className="italic">{formatTime(p.lastPlayed)}</span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </Panel>
      </div>

      {/* editor */}
      <div className="col-span-8 flex min-h-0 flex-col">
        <Panel title={editing?.id ? 'Edit profile' : 'New profile'} className="min-h-0 flex-1" bodyClassName="overflow-y-auto">
          {!editing ? (
            <p className="text-[12px] italic text-chrome-500">Select a profile on the left, or create a new one.</p>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="label mb-1.5">Name</p>
                  <input
                    className="input-dark"
                    value={editing.name}
                    maxLength={64}
                    placeholder="e.g. Survival 1.21"
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </div>
                <div>
                  <p className="label mb-1.5">Minecraft version</p>
                  <select
                    className="select-dark"
                    value={editing.versionId}
                    onChange={(e) => patch({ versionId: e.target.value })}
                  >
                    <option value="">Select a version…</option>
                    {extras_and_installed_first()}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="label mb-1.5">Game directory</p>
                  <div className="flex gap-2">
                    <input
                      className="input-dark"
                      value={editing.gameDir}
                      placeholder="default .minecraft"
                      onChange={(e) => patch({ gameDir: e.target.value })}
                    />
                    <button
                      className="btn-ghost shrink-0 !px-2.5"
                      title="Browse"
                      onClick={async () => {
                        const dir = await api.pickDir('Select game directory')
                        if (dir) patch({ gameDir: dir })
                      }}
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
                <div>
                  <p className="label mb-1.5">Java executable</p>
                  <div className="flex gap-2">
                    <input
                      className="input-dark"
                      value={editing.javaPath}
                      placeholder="auto-detect"
                      onChange={(e) => patch({ javaPath: e.target.value })}
                    />
                    <button
                      className="btn-ghost shrink-0 !px-2.5"
                      title="Browse"
                      onClick={async () => {
                        const java = await api.pickJava()
                        if (java) patch({ javaPath: java })
                      }}
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <p className="label">Minimum RAM</p>
                    <span className="font-mono text-[12px] text-chrome-200">{formatMb(editing.minRamMb)}</span>
                  </div>
                  <input
                    type="range"
                    min={512}
                    max={ramMax}
                    step={512}
                    value={editing.minRamMb}
                    className="w-full accent-blood"
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      patch({ minRamMb: v, maxRamMb: Math.max(v, editing.maxRamMb) })
                    }}
                  />
                </div>
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <p className="label">Maximum RAM</p>
                    <span className="font-mono text-[12px] text-chrome-200">{formatMb(editing.maxRamMb)}</span>
                  </div>
                  <input
                    type="range"
                    min={512}
                    max={ramMax}
                    step={512}
                    value={Math.min(editing.maxRamMb, ramMax)}
                    className="w-full accent-blood"
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      patch({ maxRamMb: v, minRamMb: Math.min(v, editing.minRamMb) })
                    }}
                  />
                </div>
              </div>

              <div>
                <p className="label mb-1.5">Extra JVM arguments</p>
                <input
                  className="input-dark"
                  value={editing.jvmArgs}
                  placeholder="e.g. -Dfabric.systemLibraries=…"
                  onChange={(e) => patch({ jvmArgs: e.target.value })}
                />
              </div>

              {error && (
                <p className="border border-blood/40 bg-blood/10 px-3 py-2 text-[12px] text-ember">{error}</p>
              )}

              <div className="flex items-center gap-3">
                <button onClick={() => void save()} className="btn-chrome h-10 px-6 text-base">
                  <Save size={15} /> {savedFlash ? 'SAVED' : 'SAVE PROFILE'}
                </button>
                {editing.id && (
                  <button
                    onClick={() => {
                      const p = profiles.find((x) => x.id === editing.id)
                      if (p) void remove(p)
                    }}
                    className="btn-danger flex items-center gap-1.5"
                  >
                    <Trash2 size={13} /> DELETE
                  </button>
                )}
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )

  function extras_and_installed_first() {
    return (
      <>
        {opts.extras.map((id) => (
          <option key={`extra-${id}`} value={id}>
            {id} (custom)
          </option>
        ))}
        <optgroup label="Installed">
          {opts.knownIds.map((id) => (
            <option key={`inst-${id}`} value={id}>
              {id}
            </option>
          ))}
        </optgroup>
        <optgroup label="Releases">
          {opts.releases.map((v) => (
            <option key={`rel-${v.id}`} value={v.id}>
              {v.id}
            </option>
          ))}
        </optgroup>
        <optgroup label="Snapshots">
          {opts.snapshots.map((v) => (
            <option key={`snap-${v.id}`} value={v.id}>
              {v.id}
            </option>
          ))}
        </optgroup>
      </>
    )
  }
}