import { Minus, Square, X } from 'lucide-react'
import StarMark from './StarMark'
import { api } from '../api'

export default function TitleBar() {
  return (
    <div className="drag relative z-10 flex h-10 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[linear-gradient(180deg,rgba(18,18,27,0.78)_0%,rgba(10,10,16,0.72)_100%)] pl-4 pr-1.5 backdrop-blur-xl">
      <div className="flex items-center gap-2.5">
        <StarMark size={20} />
        <span className="jedd-text font-display text-[19px] leading-none tracking-[0.18em]">JEDD</span>
      </div>
      <div className="no-drag flex items-center">
        <button
          className="win-btn flex h-9 w-11 items-center justify-center text-chrome-400 hover:bg-white/5 hover:text-chrome-50 active:bg-white/10"
          onClick={() => api.win.minimize()}
          title="Minimize"
        >
          <Minus size={15} />
        </button>
        <button
          className="win-btn flex h-9 w-11 items-center justify-center text-chrome-400 hover:bg-white/5 hover:text-chrome-50 active:bg-white/10"
          onClick={() => api.win.maximizeToggle()}
          title="Maximize"
        >
          <Square size={12} />
        </button>
        <button
          className="win-btn flex h-9 w-11 items-center justify-center text-chrome-400 hover:bg-blood hover:text-white active:bg-ember"
          onClick={() => api.win.close()}
          title="Close"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  )
}
