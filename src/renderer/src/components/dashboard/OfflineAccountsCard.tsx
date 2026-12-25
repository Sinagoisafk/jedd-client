import { FormEvent, useEffect, useState } from 'react'
import { AlertTriangle, Check, Loader2, Plus, Trash2, UserPlus } from 'lucide-react'
import type { AccountInfo } from '@shared/types'
import { Avatar, DashCard } from './ui'

const OFFLINE_NAME = /^[A-Za-z0-9_]{3,16}$/

interface Props {
  accounts: AccountInfo[]
  selectedAccountId: string | null
  onSelectAccount: (id: string) => void
  onAddAccount: (name: string) => Promise<string | null>
  onDeleteAccount: (id: string) => Promise<string | null>
}

export default function OfflineAccountsCard({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onAddAccount,
  onDeleteAccount
}: Props) {
  const [username, setUsername] = useState('')
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const activeId = accounts.some((a) => a.id === selectedAccountId) ? selectedAccountId : null
  const selected = accounts.find((a) => a.id === activeId) ?? accounts[0] ?? null
  const trimmed = username.trim()
  const confirming = !!selected && confirmingId === selected.id

  // Cancel an armed delete and clear stale messages if the selection or list changes.
  useEffect(() => {
    setConfirmingId(null)
    setActionError(null)
  }, [activeId, selected?.id, accounts.length])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || deleting) return
    if (!OFFLINE_NAME.test(trimmed)) {
      setActionError('Username must be 3–16 characters: letters, numbers, or underscores only.')
      return
    }
    setSubmitting(true)
    setActionError(null)
    try {
      const err = await onAddAccount(trimmed)
      if (err) setActionError(err)
      else setUsername('')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const confirmDelete = async () => {
    if (!selected || deleting) return
    const id = selected.id
    setConfirmingId(null)
    setActionError(null)
    setDeleting(true)
    try {
      const err = await onDeleteAccount(id)
      if (err) setActionError(err)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <DashCard
      title="OFFLINE ACCOUNTS"
      delay={200}
      right={<span className="jd-count-pill">{accounts.length} LOCAL</span>}
    >
      <div className="jd-offline-layout">
        {accounts.length === 0 || !selected ? (
          <div className="jd-offline-empty">
            <span className="jd-empty-icon">
              <UserPlus size={16} />
            </span>
            <div className="min-w-0">
              <p className="jd-offline-empty-title font-display text-[16px] leading-none tracking-wide text-white">
                No offline accounts yet
              </p>
              <p className="jd-offline-empty-sub mt-1.5 text-[11px] leading-relaxed text-chrome-400">
                Create a local username to play without signing in.
              </p>
            </div>
          </div>
        ) : (
          <>
            {confirming ? (
              <div
                className="jd-account-confirm jd-state-in"
                role="group"
                aria-label={`Confirm deleting ${selected.name}`}
              >
                <span className="jd-confirm-icon">
                  <AlertTriangle size={15} />
                </span>
                <p className="jd-confirm-text truncate" title={`Delete ${selected.name}?`}>
                  Delete <span className="font-semibold text-white">{selected.name}</span>?
                </p>
                <button
                  type="button"
                  className="jd-confirm-btn jd-confirm-btn--cancel"
                  onClick={() => setConfirmingId(null)}
                  autoFocus
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  className="jd-confirm-btn jd-confirm-btn--delete"
                  onClick={() => void confirmDelete()}
                  title={`Delete ${selected.name}`}
                >
                  <Trash2 size={11} />
                  DELETE
                </button>
              </div>
            ) : (
              <div className="jd-account-hero jd-state-in" key={selected.id}>
                <Avatar name={selected.name} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="jd-hero-name min-w-0 truncate font-display text-[18px] leading-none tracking-wide text-white">
                      {selected.name}
                    </p>
                    <span className="jd-tag jd-tag--offline shrink-0">OFFLINE</span>
                  </div>
                  <p className="jd-hero-sub mt-1.5 truncate text-[10px] text-chrome-400">
                    Singleplayer &amp; offline-mode servers
                  </p>
                </div>
                <button
                  type="button"
                  className="jd-account-delete"
                  onClick={() => setConfirmingId(selected.id)}
                  disabled={deleting}
                  title={`Delete ${selected.name}`}
                  aria-label={`Delete ${selected.name}`}
                >
                  <Trash2 size={12} />
                  DELETE
                </button>
              </div>
            )}

            <div className="jd-offline-chips" role="group" aria-label="Switch offline account">
              {accounts.map((a) => {
                const active = a.id === activeId
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`jd-account-pill ${active ? 'jd-account-pill--active' : ''}`}
                    onClick={() => onSelectAccount(a.id)}
                    aria-pressed={active}
                    title={`Use ${a.name}`}
                  >
                    <Avatar name={a.name} size={18} />
                    <span className="jd-pill-name max-w-[110px] truncate">{a.name}</span>
                    {active && <Check size={11} strokeWidth={2.8} className="text-ember" />}
                  </button>
                )
              })}
            </div>
          </>
        )}

        <form className="jd-offline-form" onSubmit={(e) => void submit(e)}>
          <div className="jd-input-wrap">
            <UserPlus size={13} className="jd-input-icon" />
            <input
              className="jd-input"
              placeholder="New offline username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value)
                if (actionError) setActionError(null)
              }}
              maxLength={16}
              spellCheck={false}
              disabled={submitting}
              aria-label="New offline username"
            />
          </div>
          <button type="submit" className="btn-chrome jd-add-btn" disabled={!trimmed || submitting}>
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            ADD
          </button>
        </form>

        {actionError && (
          <p className="jd-offline-error jd-state-in" role="alert">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            <span>{actionError}</span>
          </p>
        )}
      </div>
    </DashCard>
  )
}
