import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { StoreProvider, useStore } from './lib/store'
import { NavRail, RightSidebar, TitleBar } from './components/Shell'
import { Toasts } from './components/ui'
import { Snowfall } from './components/Snowfall'
import { christmasSeason } from '@shared/types'
import { Home } from './pages/Home'
import { Mods } from './pages/Mods'
import { Skins } from './pages/Skins'
import { Screenshots } from './pages/Screenshots'
import { Bedrock } from './pages/Bedrock'
import { Aim } from './pages/Aim'
import { Friends } from './pages/Friends'
import { Servers } from './pages/Servers'
import { BedrockOverlay } from './overlay/BedrockOverlay'
import { startP2PWorker } from './p2p/worker'
import { Settings } from './pages/Settings'

function Main() {
  const { page } = useStore()
  return (
    <main className="main" key={page}>
      {page === 'home' && <Home />}
      {page === 'mods' && <Mods />}
      {page === 'skins' && <Skins />}
      {page === 'screenshots' && <Screenshots />}
      {page === 'friends' && <Friends />}
      {page === 'servers' && <Servers />}
      {page === 'bedrock' && <Bedrock />}
      {page === 'aim' && <Aim />}
      {page === 'settings' && <Settings />}
    </main>
  )
}

function App() {
  const { modal, settings, sessions } = useStore()
  // while a game runs the launcher draws nothing that moves, so it takes no GPU time from the game
  const playing = Object.values(sessions).some((g) => g.status === 'launching' || g.status === 'running')
  useEffect(() => void document.documentElement.classList.toggle('game-running', playing), [playing])
  const xmas = !playing && !!settings?.theme.startsWith('christmas') && christmasSeason() && !settings.reduceMotion
  return (
    <div className="app">
      <TitleBar />
      <NavRail />
      <Main />
      <RightSidebar />
      {modal}
      <Toasts />
      {xmas && <Snowfall />}
    </div>
  )
}

// Block the browser's default "open the dropped file" behaviour everywhere except drop zones.
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => e.preventDefault())

// the Bedrock HUD window loads the same page with #overlay, the join-code worker with #p2p
if (location.hash === '#p2p') startP2PWorker()
else createRoot(document.getElementById('root')!).render(
  location.hash === '#overlay' ? (
    <BedrockOverlay />
  ) : (
    <StoreProvider>
      <App />
    </StoreProvider>
  )
)
