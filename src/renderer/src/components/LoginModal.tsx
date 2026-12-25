import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Gamepad2,
  Globe,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  UserPlus,
  X
} from 'lucide-react'
import type { AccountInfo } from '@shared/types'
import StarMark from './StarMark'
import { useStore } from '../state/store'
import { api } from '../api'
import './login-modal.css'

const OFFLINE_NAME = /^[A-Za-z0-9_]{3,16}$/

export default function LoginModal() {
  const {
    loginModal,
    loginError,
    account,
    accounts,
    closeLogin,
    openLogin,
    openOfflineLogin,
    setAccount,
    refreshSettings,
    refreshAccounts,
    switchAccount,
    removeAccount
  } = useStore()
  const [offlineName, setOfflineName] = useState('')
  const [offlineBusy, setOfflineBusy] = useState(false)
  const [offlineError, setOfflineError] = useState<string | null>(null)
  const [browserBusy, setBrowserBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const isOpen = loginModal !== 'closed'
  const isOffline = loginModal === 'offline'
  const isMicrosoft = !isOffline

  useEffect(() => {
    if (loginModal === 'offline') setOfflineError(null)
  }, [loginModal])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeLogin()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, closeLogin])

  const focusName = useCallback(() => {
    const el = nameRef.current
    if (el && document.activeElement !== el) el.focus({ preventScroll: true })
  }, [])

  // The username field has to be ready to type into the moment the dialog
  // opens. A freshly shown Electron window on Windows can be visible and
  // clickable while the OS has not really activated it yet — keystrokes vanish
  // until the user alt-tabs away and back. Ask the main process to activate the
  // window first, then put DOM focus on the field; also re-assert it when the
  // window regains focus.
  useEffect(() => {
    if (loginModal !== 'offline') return
    let disposed = false
    const timers: number[] = []
    const grab = (): void => {
      if (!disposed) focusName()
    }
    const run = async (): Promise<void> => {
      if (!document.hasFocus()) {
        try {
          await api.win.focus()
        } catch {
          // Focusing the field below still works whenever the window is active.
        }
      }
      if (disposed) return
      requestAnimationFrame(grab)
      timers.push(window.setTimeout(grab, 40), window.setTimeout(grab, 160))
    }
    void run()
    window.addEventListener('focus', grab)
    return () => {
      disposed = true
      for (const t of timers) window.clearTimeout(t)
      window.removeEventListener('focus', grab)
    }
  }, [loginModal, focusName])

  const reopenBrowser = async (): Promise<void> => {
    if (browserBusy) return
    setBrowserBusy(true)
    try {
      await api.reopenLoginBrowser()
    } catch {
      // The main process emits an auth error event if the browser cannot open.
    } finally {
      setBrowserBusy(false)
    }
  }

  const submitOffline = async (e?: React.FormEvent): Promise<void> => {
    e?.preventDefault()
    const name = offlineName.trim()
    if (!OFFLINE_NAME.test(name)) {
      setOfflineError('Username must be 3–16 characters: letters, numbers, or underscores only.')
      return
    }
    setOfflineBusy(true)
    setOfflineError(null)
    try {
      const acc = await api.offlineLogin(name)
      setAccount(acc)
      await refreshSettings()
      await refreshAccounts()
      setOfflineName('')
      closeLogin()
    } catch (err) {
      setOfflineError(err instanceof Error ? err.message : String(err))
    } finally {
      setOfflineBusy(false)
    }
  }

  const pickAccount = async (acc: AccountInfo): Promise<void> => {
    setOfflineError(null)
    if (account?.id === acc.id) {
      closeLogin()
      return
    }
    setOfflineBusy(true)
    try {
      await switchAccount(acc.id)
      closeLogin()
    } catch (err) {
      setOfflineError(err instanceof Error ? err.message : String(err))
    } finally {
      setOfflineBusy(false)
    }
  }

  const removeSaved = async (acc: AccountInfo): Promise<void> => {
    if (!window.confirm(`Remove "${acc.name}" from this launcher?`)) return
    try {
      await removeAccount(acc.id)
    } catch (err) {
      setOfflineError(err instanceof Error ? err.message : String(err))
    }
  }

  const selectMicrosoftTab = (): void => {
    if (loginModal === 'offline') openLogin()
  }

  const selectOfflineTab = (): void => {
    if (loginModal !== 'offline') openOfflineLogin()
  }

  if (!isOpen) return null

  return (
    <div key="overlay" className="jl-overlay" onMouseDown={closeLogin}>
      <div
        className="jl-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="jl-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="jl-aura" aria-hidden />

        <div className="jl-topbar">
          <span className="jl-top-label">
            <Lock size={10} strokeWidth={2.4} /> Account access
          </span>
          <button
            type="button"
            className="jl-close"
            onClick={closeLogin}
            title="Close"
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        <div className="jl-hero">
          <div className="jl-emblem" aria-hidden>
            <StarMark size={32} />
          </div>
          <div className="jl-wordmark jedd-text font-display">JEDD</div>
        </div>

        <div className="jl-tabs" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            aria-selected={isMicrosoft}
            className={`jl-tab ${isMicrosoft ? 'jl-tab--active' : ''}`}
            onClick={selectMicrosoftTab}
          >
            <ShieldCheck size={14} /> Microsoft
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isOffline}
            className={`jl-tab ${isOffline ? 'jl-tab--active' : ''}`}
            onClick={selectOfflineTab}
          >
            <Gamepad2 size={14} /> Offline
          </button>
        </div>

        <div className="jl-body">
          {loginModal === 'waiting-browser' && (
            <div className="jl-panel jl-panel--center" role="tabpanel">
              <div className="jl-lead">
                <h2 id="jl-title" className="jl-title">
                  Finish signing in
                </h2>
                <p className="jl-sub">
                  Your browser is open with Microsoft’s official sign-in page. Complete the sign-in
                  there and JEDD will bring you right back.
                </p>
              </div>

              <div className="jl-orb" aria-hidden>
                <div className="jl-orb-core">
                  <StarMark size={27} />
                </div>
              </div>

              <div className="jl-steps" aria-label="Sign-in steps">
                <div className="jl-step jl-step--active">
                  <span className="jl-step-icon">
                    <Globe size={12} />
                  </span>
                  <span>Browser</span>
                </div>
                <span className="jl-step-link" aria-hidden />
                <div className="jl-step">
                  <span className="jl-step-icon">
                    <ShieldCheck size={12} />
                  </span>
                  <span>Xbox</span>
                </div>
                <span className="jl-step-link" aria-hidden />
                <div className="jl-step">
                  <span className="jl-step-icon">
                    <Gamepad2 size={12} />
                  </span>
                  <span>Minecraft</span>
                </div>
              </div>

              <div className="jl-actions">
                <button
                  type="button"
                  className="btn-chrome jl-primary"
                  onClick={() => void reopenBrowser()}
                  disabled={browserBusy}
                >
                  <ExternalLink size={14} /> OPEN BROWSER AGAIN
                </button>
                <button type="button" className="btn-ghost jl-secondary" onClick={closeLogin}>
                  CANCEL
                </button>
              </div>

              <p className="jl-note">
                <Lock size={11} className="jl-note-icon" />
                <span>
                  Sign-in happens on Microsoft’s official page. JEDD never sees your password.
                </span>
              </p>
            </div>
          )}

          {loginModal === 'error' && (
            <div className="jl-panel jl-panel--center" role="tabpanel">
              <div className="jl-state-icon jl-state-icon--error" aria-hidden>
                <AlertTriangle size={21} />
              </div>
              <div className="jl-lead">
                <h2 id="jl-title" className="jl-title">
                  Sign-in couldn’t be completed
                </h2>
                <p className="jl-sub">
                  Microsoft didn’t finish the sign-in. You can try again below.
                </p>
              </div>
              <div className="jl-error-box" role="alert">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>{loginError ?? 'Something went wrong while signing in. Try again.'}</span>
              </div>
              <div className="jl-actions">
                <button type="button" className="btn-chrome jl-primary" onClick={openLogin}>
                  <ShieldCheck size={14} /> TRY AGAIN
                </button>
                <button type="button" className="btn-ghost jl-secondary" onClick={closeLogin}>
                  CLOSE
                </button>
              </div>
            </div>
          )}

          {loginModal === 'offline' && (
            <form
              role="tabpanel"
              onSubmit={(e) => void submitOffline(e)}
              className="jl-panel jl-panel--left"
            >
              <div className="jl-lead jl-lead--left">
                <h2 id="jl-title" className="jl-title">
                  Offline account
                </h2>
                <p className="jl-sub">
                  Play without signing in. Works in singleplayer and offline-mode servers; premium
                  servers reject it.
                </p>
              </div>

              {accounts.length > 0 && (
                <div className="jl-saved">
                  <div className="jl-saved-head">
                    <span className="jl-label">Saved accounts</span>
                    <span className="jl-saved-hint">Pick one to play</span>
                  </div>
                  <div className="jl-account-list">
                    {accounts.map((acc) => {
                      const active = account?.id === acc.id
                      return (
                        <div
                          key={acc.id}
                          className={`jl-account ${active ? 'jl-account--active' : ''}`}
                        >
                          <button
                            type="button"
                            disabled={offlineBusy}
                            onClick={() => void pickAccount(acc)}
                            className="jl-account-main"
                            title={`Use ${acc.name}`}
                          >
                            {acc.type === 'offline' ? (
                              <span className="jl-avatar" aria-hidden>
                                {acc.name.slice(0, 1).toUpperCase()}
                              </span>
                            ) : (
                              <img
                                src={`https://mc-heads.net/avatar/${acc.uuid}/28`}
                                alt=""
                                className="jl-avatar jl-avatar--img"
                                draggable={false}
                              />
                            )}
                            <span className="jl-account-name">{acc.name}</span>
                            <span className={`jl-account-badge jl-account-badge--${acc.type}`}>
                              {acc.type === 'offline' ? 'Cracked' : 'Microsoft'}
                            </span>
                            {active && (
                              <Check size={13} strokeWidth={2.6} className="jl-account-check" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeSaved(acc)}
                            className="jl-account-remove"
                            title={`Remove ${acc.name}`}
                            aria-label={`Remove ${acc.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="jl-add">
                <label className="jl-label" htmlFor="jl-offline-name">
                  {accounts.length > 0 ? 'Or add another offline username' : 'Choose a username'}
                </label>
                <div className="jl-input-row">
                  <div className="jl-input-wrap">
                    <UserPlus size={13} className="jl-input-icon" />
                    <input
                      id="jl-offline-name"
                      ref={nameRef}
                      className="jl-input"
                      value={offlineName}
                      maxLength={16}
                      placeholder="e.g. Steve"
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(e) => {
                        setOfflineName(e.target.value)
                        setOfflineError(null)
                      }}
                    />
                  </div>
                  <button type="submit" disabled={offlineBusy} className="btn-chrome jl-play-btn">
                    {offlineBusy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Gamepad2 size={14} />
                    )}
                    {offlineBusy ? 'STARTING…' : accounts.length > 0 ? 'ADD & PLAY' : 'PLAY OFFLINE'}
                  </button>
                </div>
                {offlineError && (
                  <p className="jl-error-box jl-error-box--inline" role="alert">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>{offlineError}</span>
                  </p>
                )}
              </div>

              <p className="jl-note jl-note--left">
                <Gamepad2 size={11} className="jl-note-icon" />
                <span>Offline accounts skip Microsoft sign-in and ownership checks.</span>
              </p>
            </form>
          )}
        </div>

        <footer className="jl-foot">
          {isOffline ? (
            <>
              <Gamepad2 size={10} />
              <span>Offline mode</span>
              <span className="jl-foot-sep" />
              <span>No sign-in required</span>
            </>
          ) : (
            <>
              <Lock size={10} />
              <span>Official Microsoft sign-in</span>
              <span className="jl-foot-sep" />
              <span>Encrypted locally</span>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
