import { useCallback, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Cpu, MemoryStick, Package } from 'lucide-react'
import type { ProfileConfig } from '@shared/types'
import { DashCard, PortalMenu, formatMb } from './ui'

interface Props {
  profiles: ProfileConfig[]
  activeProfile: ProfileConfig | null
  javaLabel: string
  onSelectProfile: (id: string) => void
  onManage: () => void
}

function initial(name: string): string {
  return (name.trim().slice(0, 1) || '?').toUpperCase()
}

export default function ActiveProfileCard({
  profiles,
  activeProfile,
  javaLabel,
  onSelectProfile,
  onManage
}: Props) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const triggerRef = useRef<HTMLDivElement>(null)

  return (
    <DashCard
      title="ACTIVE PROFILE"
      className="jd-area-active"
      right={
        <button type="button" className="jd-link-btn" onClick={onManage}>
          MANAGE <ArrowUpRight size={11} />
        </button>
      }
    >
      {profiles.length === 0 || !activeProfile ? (
        <div className="jd-empty flex-1">
          <span className="jd-empty-icon">
            <Package size={18} />
          </span>
          <p className="font-display text-[17px] tracking-wide text-white">No profiles yet</p>
          <p className="max-w-[260px] text-[11px] leading-relaxed text-chrome-400">
            Create a profile to choose a Minecraft version, memory and Java settings.
          </p>
          <button type="button" className="btn-chrome mt-1 h-9 px-5 text-[14px]" onClick={onManage}>
            CREATE PROFILE
          </button>
        </div>
      ) : (
        <div className="jd-active-body flex flex-1 flex-col gap-3">
          <div ref={triggerRef} className="relative">
            <button
              type="button"
              className="jd-select-trigger"
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              <span className="jd-emblem">{initial(activeProfile.name)}</span>
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-2">
                  <span className="truncate font-display text-[20px] leading-none tracking-wide text-white">
                    {activeProfile.name}
                  </span>
                  <span className="jd-ready-tag">
                    <span className="jd-dot jd-dot--green" /> READY
                  </span>
                </span>
                <span className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] text-chrome-400">
                  <span className="text-chrome-200">Minecraft {activeProfile.versionId}</span>
                  <span className="text-chrome-500">·</span>
                  <span>
                    {formatMb(activeProfile.minRamMb)}–{formatMb(activeProfile.maxRamMb)} RAM
                  </span>
                </span>
              </span>
              <span className={`jd-chevron ${open ? 'jd-chevron--open' : ''}`}>
                <ChevronDown size={16} />
              </span>
            </button>

            <PortalMenu open={open} anchorRef={triggerRef} onClose={close} label="Select profile">
              <p className="px-2 pb-1.5 pt-1 font-label text-[9px] font-semibold uppercase italic tracking-[0.2em] text-chrome-500">
                Switch profile
              </p>
              {profiles.map((p) => {
                const selected = p.id === activeProfile.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`jd-menu-item ${selected ? 'jd-menu-item--active' : ''}`}
                    onClick={() => {
                      onSelectProfile(p.id)
                      setOpen(false)
                    }}
                  >
                    <span className="jd-emblem jd-emblem--sm">{initial(p.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[15px] leading-none tracking-wide text-white">
                        {p.name}
                      </span>
                      <span className="mt-1 block font-mono text-[10px] text-chrome-400">
                        {p.versionId} · {formatMb(p.minRamMb)}–{formatMb(p.maxRamMb)}
                      </span>
                    </span>
                    {selected && (
                      <span className="jd-menu-check">
                        <Check size={13} strokeWidth={2.6} />
                      </span>
                    )}
                  </button>
                )
              })}
            </PortalMenu>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="jd-meta-chip" title={`Minecraft ${activeProfile.versionId}`}>
              <span className="jd-meta-icon jd-meta-icon--red">
                <Package size={13} />
              </span>
              <span className="min-w-0">
                <span className="block font-label text-[9px] font-semibold uppercase italic tracking-[0.16em] text-chrome-500">
                  Version
                </span>
                <span className="block truncate font-mono text-[11px] font-semibold text-chrome-100">
                  {activeProfile.versionId}
                </span>
              </span>
            </div>
            <div className="jd-meta-chip" title="Allocated memory">
              <span className="jd-meta-icon jd-meta-icon--blue">
                <MemoryStick size={13} />
              </span>
              <span className="min-w-0">
                <span className="block font-label text-[9px] font-semibold uppercase italic tracking-[0.16em] text-chrome-500">
                  Memory
                </span>
                <span className="block truncate font-mono text-[11px] font-semibold text-chrome-100">
                  {formatMb(activeProfile.minRamMb)}–{formatMb(activeProfile.maxRamMb)}
                </span>
              </span>
            </div>
            <div className="jd-meta-chip" title={javaLabel}>
              <span className="jd-meta-icon jd-meta-icon--chrome">
                <Cpu size={13} />
              </span>
              <span className="min-w-0">
                <span className="block font-label text-[9px] font-semibold uppercase italic tracking-[0.16em] text-chrome-500">
                  Java
                </span>
                <span className="block truncate font-mono text-[11px] font-semibold text-chrome-100">
                  {javaLabel}
                </span>
              </span>
            </div>
          </div>
        </div>
      )}
    </DashCard>
  )
}
