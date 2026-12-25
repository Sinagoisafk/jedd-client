import { Loader2, Square, Zap } from 'lucide-react'
import type { LaunchState } from '@shared/types'

interface Props {
  state: LaunchState
  disabled?: boolean
  disabledReason?: string
  onLaunch: () => void
  onCancel: () => void
}

// The reference's lightning bolt, as the launcher's primary action:
// a skewed chrome slab with chromatic edges.
export default function BoltButton({ state, disabled, disabledReason, onLaunch, onCancel }: Props) {
  if (state.status === 'running') {
    return (
      <button
        onClick={onCancel}
        className="btn-chrome flame-fill h-16 w-full text-2xl !text-white"
        title="Stop the game"
      >
        <Square size={20} fill="currentColor" />
        STOP
      </button>
    )
  }

  if (state.status === 'starting') {
    return (
      <button disabled className="btn-chrome h-16 w-full text-2xl">
        <Loader2 size={20} className="animate-spin" />
        STARTING
      </button>
    )
  }

  return (
    <button
      onClick={onLaunch}
      disabled={disabled}
      title={disabled ? disabledReason : 'Launch the selected profile'}
      className="btn-chrome echo h-16 w-full text-2xl"
    >
      <Zap size={22} fill="currentColor" />
      LAUNCH
    </button>
  )
}
