import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronDown,
  Loader2,
  Plus,
  Square,
  Zap
} from 'lucide-react'
import type { AccountInfo, LaunchState, ProfileConfig } from '@shared/types'
import { Avatar, DashCard, Dot, PortalMenu, StatusPill, formatElapsed, formatMb, formatTime } from './ui'

interface Props {
  activeProfile: ProfileConfig | null
  account: AccountInfo | null
  accounts: AccountInfo[]
  launchState: LaunchState
  error: string | null
  onLaunch: () => void
  onCancel: () => void
  onSelectAccount: (id: string) => void
  onAddAccount: () => void
  onOpenLogin: () => void
  onPlayOffline: () => void
}

function statusPill(state: LaunchState) {
  switch (state.status) {
    case 'starting':
      return (
        <StatusPill tone="starting">
          <Loader2 size={10} className="animate-spin" /> STARTING
        </StatusPill>
      )
    case 'running':
      return (
        <StatusPill tone="running">
          <Dot tone="red" /> RUNNING
        </StatusPill>
      )
    case 'exited':
      return <StatusPill tone="neutral">EXITED</StatusPill>
    case 'error':
      return (
        <StatusPill tone="error">
          <Dot tone="red" /> ERROR
        </StatusPill>
      )
    default:
      return (
        <StatusPill tone="ready">
          <Dot tone="green" /> READY
        </StatusPill>
      )
  }
}

export default function LaunchCard({
  activeProfile,
  account,
  accounts,
  launchState,
  error,
  onLaunch,
  onCancel,
  onSelectAccount,
  onAddAccount,
  onOpenLogin,
  onPlayOffline
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const chipRef = useRef<HTMLDivElement>(null)
  // Matches the large/full-screen CSS tier so the portal list stays wide enough
  // for the scaled account rows without wrapping.
  const menuWidth = window.innerWidth >= 1500 && window.innerHeight >= 960 ? 300 : 240

  // LaunchState carries no start timestamp (and no numeric progress), so the
  // running clock is tracked locally for display and the starting bar is
  // indeterminate.
  useEffect(() => {
    if (launchState.status !== 'running') {
      setElapsed(0)
      return
    }
    setElapsed(0)
    const id = window.setInterval(() => setElapsed((v) => v + 1), 1000)
    return () => window.clearInterval(id)
  }, [launchState.status])

  const shownError = error ?? (launchState.status === 'error' ? launchState.message ?? 'Launch failed.' : null)
  const menuAccounts =
    account && !accounts.some((a) => a.id === account.id) ? [account, ...accounts] : accounts

  return (
    <DashCard
      title="LAUNCH"
      delay={60}
      className="jd-area-launch"
      bodyClassName="flex flex-col"
      right={
        !activeProfile && launchState.status === 'idle' ? (
          <StatusPill tone="neutral">NO PROFILE</StatusPill>
        ) : (
          statusPill(launchState)
        )
      }
    >
      {!account ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-3">
          <p className="jd-no-account-text text-[12px] leading-relaxed text-chrome-300">
            Sign in with Microsoft, or jump straight in with an offline username — singleplayer and
            offline-mode servers only.
          </p>
          {accounts.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <span className="label mr-1">Saved accounts</span>
              {accounts.map((a) => (
                <button key={a.id} type="button" onClick={() => onSelectAccount(a.id)} className="btn-ghost">
                  {a.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3">
            <button type="button" onClick={onOpenLogin} className="btn-chrome h-11 px-6 text-lg">
              SIGN IN
            </button>
            <button type="button" onClick={onPlayOffline} className="btn-ghost h-11 px-5 text-sm">
              PLAY OFFLINE
            </button>
          </div>
          {shownError && (
            <p className="jd-error-banner w-full" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{shownError}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-3">
          {/* selected version + account summary */}
          <div className="jd-launch-summary">
            <span className="jd-version-tile">
              <Boxes size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="jd-launch-title truncate font-display text-[16px] leading-none tracking-wide text-white">
                {activeProfile ? `Minecraft ${activeProfile.versionId}` : 'No profile selected'}
              </p>
              <p className="jd-launch-sub mt-1 truncate font-mono text-[10px] text-chrome-400">
                {activeProfile
                  ? `${activeProfile.name} · ${formatMb(activeProfile.minRamMb)}–${formatMb(activeProfile.maxRamMb)} RAM`
                  : 'Create a profile to launch'}
              </p>
            </div>

            <div ref={chipRef} className="relative shrink-0">
              <button
                type="button"
                className="jd-account-chip"
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                title={`${account.name} — ${account.type === 'offline' ? 'offline account' : 'Microsoft account'}`}
              >
                <Avatar name={account.name} size={22} />
                <span className="jd-account-chip-name max-w-[96px] truncate font-label text-[11px] font-semibold italic tracking-wider text-chrome-100">
                  {account.name}
                </span>
                <ChevronDown
                  size={12}
                  className={`text-chrome-400 transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <PortalMenu
                open={menuOpen}
                anchorRef={chipRef}
                onClose={closeMenu}
                align="right"
                width={menuWidth}
                label="Select account"
              >
                <p className="px-2 pb-1.5 pt-1 font-label text-[9px] font-semibold uppercase italic tracking-[0.2em] text-chrome-500">
                  Playing as
                </p>
                {menuAccounts.map((a) => {
                  const selected = a.id === account.id
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`jd-menu-item ${selected ? 'jd-menu-item--active' : ''}`}
                      onClick={() => {
                        onSelectAccount(a.id)
                        setMenuOpen(false)
                      }}
                    >
                      <Avatar name={a.name} size={24} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-label text-[12px] font-semibold tracking-wide text-white">
                          {a.name}
                        </span>
                        <span className="block text-[9px] uppercase tracking-wider text-chrome-500">
                          {a.type === 'offline' ? 'Offline account' : 'Microsoft account'}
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
                <div className="my-1 h-px bg-white/[0.07]" />
                <button
                  type="button"
                  className="jd-menu-item"
                  onClick={() => {
                    setMenuOpen(false)
                    onAddAccount()
                  }}
                >
                  <span className="jd-menu-add">
                    <Plus size={13} />
                  </span>
                  <span className="font-label text-[11px] font-semibold italic tracking-wider text-chrome-200">
                    ADD OR MANAGE ACCOUNTS
                  </span>
                </button>
              </PortalMenu>
            </div>
          </div>

          {/* primary action */}
          {launchState.status === 'starting' ? (
            <div key="starting" className="jd-state-in flex flex-col gap-2">
              <div className="jd-launch-wrap">
                <button type="button" disabled className="btn-chrome jd-launch-btn jd-launch-btn--starting">
                  <span className="jd-launch-fill jd-launch-fill--indeterminate" />
                  <span className="relative z-10 flex items-center gap-2.5">
                    <Loader2 size={22} className="animate-spin" />
                    STARTING
                  </span>
                </button>
              </div>
              <div className="jd-progress jd-progress--live jd-progress--indeterminate">
                <div className="jd-progress-fill" />
              </div>
            </div>
          ) : launchState.status === 'running' ? (
            <div key="running" className="jd-state-in jd-launch-wrap jd-launch-wrap--running">
              <button
                type="button"
                onClick={onCancel}
                className="btn-chrome flame-fill jd-launch-btn jd-launch-btn--running !text-white"
                title="Stop the game"
              >
                <Square size={20} fill="currentColor" />
                STOP GAME
              </button>
            </div>
          ) : (
            <div
              key="idle"
              className={`jd-state-in jd-launch-wrap ${!activeProfile ? 'jd-launch-wrap--disabled' : ''}`}
            >
              <button
                type="button"
                onClick={onLaunch}
                disabled={!activeProfile}
                title={!activeProfile ? 'Create a profile first' : 'Launch the selected profile'}
                className="btn-chrome echo jd-launch-btn"
              >
                <Zap size={23} fill="currentColor" />
                LAUNCH
              </button>
            </div>
          )}

          {/* status footer */}
          <div className="jd-launch-footer flex items-center justify-between gap-3 text-[10px] text-chrome-400">
            {launchState.status === 'starting' ? (
              <>
                <span key="starting-label" className="jd-stage-text label !text-[10px]">
                  {launchState.message ?? 'Preparing game…'}
                </span>
                <span className="font-mono">Please wait</span>
              </>
            ) : launchState.status === 'running' ? (
              <>
                <span className="label flex items-center gap-1.5 !text-[10px] !text-chrome-200">
                  <Dot tone="red" /> Game is running
                </span>
                <span className="font-mono text-chrome-200">{formatElapsed(elapsed)}</span>
              </>
            ) : (
              <>
                <span className="label truncate !text-[10px]">
                  {activeProfile ? `${activeProfile.name} · ${activeProfile.versionId}` : 'No profile selected'}
                </span>
                <span className="shrink-0 font-mono">
                  {launchState.status === 'exited' && launchState.code != null
                    ? `last exit: code ${launchState.code}`
                    : `Last played ${formatTime(activeProfile?.lastPlayed)}`}
                </span>
              </>
            )}
          </div>

          {shownError && (
            <p className="jd-error-banner" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{shownError}</span>
            </p>
          )}
        </div>
      )}
    </DashCard>
  )
}
