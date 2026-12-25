import { StoreProvider, useStore } from './state/store'
import TitleBar from './components/TitleBar'
import Sidebar from './components/Sidebar'
import LoginModal from './components/LoginModal'
import ClickFX from './components/ClickFX'
import Background from './components/Background'
import Dashboard from './pages/Dashboard'
import Versions from './pages/Versions'
import Profiles from './pages/Profiles'
import Console from './pages/Console'
import Settings from './pages/Settings'

function Shell() {
  const { page } = useStore()
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* one continuous skull + flame artwork behind the whole launcher */}
      <Background />

      <TitleBar />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <main className="relative min-w-0 flex-1 overflow-hidden">
          <div className="relative z-10 h-full">
            {/* Pages swap immediately — no exit wait, just a quick GPU-composited fade-in. */}
            <div key={page} className="page-in h-full">
              {page === 'dashboard' && <Dashboard />}
              {page === 'versions' && <Versions />}
              {page === 'profiles' && <Profiles />}
              {page === 'console' && <Console />}
              {page === 'settings' && <Settings />}
            </div>
          </div>
        </main>
        <LoginModal />
      </div>
      <ClickFX />
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
