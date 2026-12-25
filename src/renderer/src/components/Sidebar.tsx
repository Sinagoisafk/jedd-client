import { LogIn, Package, SlidersHorizontal, Terminal, Users, Zap, type LucideIcon } from 'lucide-react'
import { useStore, type Page } from '../state/store'
import { api } from '../api'

const NAV: { id: Page; icon: LucideIcon; label: string }[] = [
  { id: 'dashboard', icon: Zap, label: 'PLAY' },
  { id: 'versions', icon: Package, label: 'VERSIONS' },
  { id: 'profiles', icon: Users, label: 'PROFILES' },
  { id: 'console', icon: Terminal, label: 'CONSOLE' },
  { id: 'settings', icon: SlidersHorizontal, label: 'SETTINGS' }
]

export default function Sidebar() {
  const { page, setPage, account, openLogin, openOfflineLogin } = useStore()

  return (
    <nav className="relative z-10 flex w-[92px] shrink-0 flex-col border-r border-white/[0.07] bg-[#08080d]/60 backdrop-blur-xl">
      <div className="mt-3.5 flex flex-1 flex-col items-stretch gap-1.5 px-2.5">
        {NAV.map(({ id, icon: Icon, label }) => {
          const active = page === id
          return (
            <button
              key={id}
              onClick={() => setPage(id)}
              data-active={active ? 'true' : 'false'}
              className="nav-item group flex flex-col items-center gap-1.5 px-1 py-3"
            >
              <Icon
                size={18}
                className={`transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95 ${
                  active ? 'text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.35)]' : 'text-chrome-400 group-hover:text-chrome-200'
                }`}
              />
              <span
                className={`font-label text-[10px] font-semibold italic tracking-[0.14em] transition-colors duration-150 ease-out ${
                  active ? 'text-white' : 'text-chrome-400 group-hover:text-chrome-200'
                }`}
              >
                {label}
              </span>
            </button>
          )
        })}
      </div>

      <div className="border-t border-white/[0.07] p-3">
        {account ? (
          <button
            onClick={() => setPage('settings')}
            className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 py-2.5 backdrop-blur transition-colors duration-150 ease-out hover:border-white/25 hover:bg-white/[0.07] active:bg-white/[0.1]"
            title={`${account.name} — ${account.type === 'offline' ? 'offline account' : 'Microsoft account'}`}
          >
            {account.type === 'offline' ? (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 bg-gradient-to-b from-white/15 to-white/5 font-display text-[13px] leading-none text-chrome-50">
                {account.name.slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <img
                src={`https://mc-heads.net/avatar/${account.uuid}/32`}
                alt={account.name}
                className="h-7 w-7 rounded-md"
                draggable={false}
              />
            )}
            <span className="w-full truncate text-center font-label text-[10px] font-semibold italic tracking-wider text-chrome-200">
              {account.name}
            </span>
          </button>
        ) : (
          <div className="flex flex-col gap-1.5">
            <button onClick={openLogin} className="btn-ghost flex w-full items-center justify-center gap-1.5 !px-1">
              <LogIn size={12} />
              <span className="text-[10px]">SIGN IN</span>
            </button>
            <button onClick={openOfflineLogin} className="btn-ghost flex w-full items-center justify-center !px-1">
              <span className="text-[10px]">OFFLINE</span>
            </button>
          </div>
        )}
      </div>
    </nav>
  )
}
