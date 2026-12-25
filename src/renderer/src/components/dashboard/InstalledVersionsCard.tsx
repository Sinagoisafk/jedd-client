import { ArrowUpRight, Box, Check, Package } from 'lucide-react'
import type { McVersionEntry } from '@shared/types'
import { DashCard, formatDate } from './ui'

interface Props {
  installed: McVersionEntry[]
  selectedVersionId: string | null
  onSelect: (id: string) => void
  onBrowse: () => void
}

export default function InstalledVersionsCard({ installed, selectedVersionId, onSelect, onBrowse }: Props) {
  return (
    <DashCard
      title="INSTALLED VERSIONS"
      delay={160}
      className="jd-area-installed"
      bodyClassName="flex flex-col"
      right={<span className="jd-count-pill">{installed.length} INSTALLED</span>}
    >
      {installed.length === 0 ? (
        <div className="jd-empty flex-1">
          <span className="jd-empty-icon">
            <Package size={18} />
          </span>
          <p className="font-display text-[17px] tracking-wide text-white">No versions installed</p>
          <p className="max-w-[230px] text-[11px] leading-relaxed text-chrome-400">
            Download a Minecraft version to see it here and use it in your profiles.
          </p>
          <button type="button" className="btn-ghost mt-1 flex items-center gap-1.5" onClick={onBrowse}>
            BROWSE VERSIONS <ArrowUpRight size={11} />
          </button>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-2">
          <div className="jd-installed-list flex flex-col gap-2">
            {installed.map((v) => {
              const active = v.id === selectedVersionId
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`jd-version-row ${active ? 'jd-version-row--active' : ''}`}
                  onClick={() => onSelect(v.id)}
                  disabled={!selectedVersionId}
                  aria-pressed={active}
                  title={
                    selectedVersionId
                      ? `Use ${v.id} for the active profile`
                      : 'Create a profile first'
                  }
                >
                  <span
                    className={`jd-version-tile jd-version-tile--sm ${active ? 'jd-version-tile--active' : ''}`}
                  >
                    <Box size={15} />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-mono text-[12px] font-semibold text-chrome-50">
                      {v.id}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5">
                      <span
                        className={`jd-type-badge ${
                          v.type === 'snapshot' ? 'jd-type-badge--snapshot' : 'jd-type-badge--release'
                        }`}
                      >
                        {v.type}
                      </span>
                      <span className="jd-version-date text-[10px] text-chrome-500">
                        {formatDate(v.releaseTime)}
                      </span>
                    </span>
                  </span>
                  {active ? (
                    <span className="jd-version-check" aria-label="Selected">
                      <Check size={12} strokeWidth={2.8} />
                    </span>
                  ) : (
                    <span className="jd-version-radio" aria-hidden />
                  )}
                </button>
              )
            })}
          </div>
          <p className="jd-installed-hint mt-0.5 text-center text-[10px] italic text-chrome-500">
            {selectedVersionId
              ? 'Select a version to use it for the active profile.'
              : 'Create a profile to use an installed version.'}
          </p>
        </div>
      )}
    </DashCard>
  )
}
