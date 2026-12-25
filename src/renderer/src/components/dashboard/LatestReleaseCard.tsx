import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw
} from 'lucide-react'
import { DashCard } from './ui'

export type LatestState = 'loading' | 'installed' | 'not-installed' | 'installing' | 'error'

interface Props {
  version: string
  releaseDate: string
  state: LatestState
  progress: number
  stageLabel?: string
  error?: string | null
  onInstall: () => void
  onRetry: () => void
}

function installStage(p: number): string {
  if (p < 3) return 'Resolving version files…'
  if (p < 30) return 'Downloading client…'
  if (p < 55) return 'Downloading libraries…'
  if (p < 60) return 'Extracting natives…'
  if (p < 100) return 'Downloading assets…'
  return 'Finalizing installation…'
}

export default function LatestReleaseCard({
  version,
  releaseDate,
  state,
  progress,
  stageLabel,
  error,
  onInstall,
  onRetry
}: Props) {
  const pct = Math.max(0, Math.min(100, progress))
  const stage = stageLabel ?? installStage(pct)

  return (
    <DashCard
      title="LATEST RELEASE"
      delay={100}
      className="jd-area-latest"
      bodyClassName="flex flex-col"
      right={<span className="jd-tag jd-tag--release">RELEASE</span>}
    >
      <div className="flex flex-1 flex-col justify-between gap-3">
        <div className="jd-release-hero flex items-center gap-3">
          <span
            className={`jd-release-tile ${state === 'installing' ? 'jd-release-tile--installing' : ''}`}
          >
            <Box size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="jd-release-version truncate font-display text-[32px] leading-none tracking-wide text-white">
              {version}
            </p>
            <p className="jd-release-sub mt-1.5 text-[10px] leading-relaxed text-chrome-400">
              Minecraft: Java Edition
              {releaseDate && (
                <>
                  <span className="mx-1.5 text-chrome-500">·</span>
                  <span className="text-chrome-500">Released {releaseDate}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {state === 'loading' && (
          <div className="jd-install-box jd-state-in">
            <div className="flex items-center gap-1.5 font-label text-[10px] font-semibold uppercase italic tracking-wider text-chrome-100">
              <Loader2 size={11} className="shrink-0 animate-spin text-amber-300" />
              <span className="truncate">Checking latest release…</span>
            </div>
            <div className="jd-progress jd-progress--indeterminate">
              <div className="jd-progress-fill" />
            </div>
          </div>
        )}

        {state === 'installed' && (
          <div className="jd-success-strip jd-state-in">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0 text-emerald-300" />
              <span className="font-label text-[11px] font-semibold uppercase italic tracking-wider text-emerald-100">
                Installed &amp; ready
              </span>
            </span>
            <button type="button" className="jd-mini-btn" onClick={onInstall} title="Reinstall this version">
              <RotateCcw size={11} /> REINSTALL
            </button>
          </div>
        )}

        {state === 'not-installed' && (
          <button
            type="button"
            className="btn-chrome jd-install-btn jd-state-in h-10 w-full text-[16px]"
            onClick={onInstall}
            title="Install this version"
          >
            <Download size={15} />
            INSTALL {version}
          </button>
        )}

        {state === 'installing' && (
          <div className="jd-install-box jd-state-in">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 font-label text-[10px] font-semibold uppercase italic tracking-wider text-chrome-100">
                <Loader2 size={11} className="shrink-0 animate-spin text-amber-300" />
                <span key={stage} className="jd-stage-text truncate">
                  {stage}
                </span>
              </span>
              <span className="jd-num shrink-0 font-mono text-[10px] font-semibold text-chrome-100">
                {Math.round(pct)}%
              </span>
            </div>
            <div className="jd-progress jd-progress--live">
              <div className="jd-progress-fill" style={{ width: `${pct}%` }} />
              <span
                className="jd-progress-head"
                style={{ left: `${pct}%`, opacity: pct > 0.5 ? 1 : 0 }}
              />
            </div>
          </div>
        )}

        {state === 'error' && (
          <div className="jd-state-in flex flex-col gap-2">
            <p className="jd-error-banner" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>
                {error ?? 'Could not reach the Mojang version manifest. Check your connection.'}
              </span>
            </p>
            <button
              type="button"
              className="btn-ghost jd-retry-btn flex h-9 w-full items-center justify-center gap-1.5"
              onClick={onRetry}
            >
              <RefreshCw size={12} /> RETRY
            </button>
          </div>
        )}
      </div>
    </DashCard>
  )
}
