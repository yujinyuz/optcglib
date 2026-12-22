import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useAppStore } from './store'
import Layout from './components/Layout'
import CardGrid from './components/CardGrid'
import CardDetail from './components/CardDetail'
import DeckPage from './components/DeckPage'
import PricesPage from './components/PricesPage'
import CardModal from './components/CardModal'
import UpdateBanner from './components/UpdateBanner'
import { Icon, Toast } from './components/ui'

// Console easter egg for curious developers
console.log(
  '%c⚓ OPTCG Lib — Offline One Piece TCG Database',
  'color: #c8963e; font-weight: bold; font-size: 14px;',
)
console.log(
  '%cBuilt for players, by players. Find any card in under 5 seconds.',
  'color: #64748b; font-size: 11px;',
)

const loadingMessages = [
  'Loading database...',
  'Preparing card catalog...',
  'Indexing sets and rarities...',
  'Almost ready...',
]

function OfflineIndicator({ updateAvailable }: { updateAvailable: boolean }) {
  const showOfflineToast = useAppStore((state) => state.showOfflineToast)
  const dismissOfflineToast = useAppStore((state) => state.dismissOfflineToast)

  useEffect(() => {
    if (showOfflineToast) {
      const timer = setTimeout(() => dismissOfflineToast(), 5000)
      return () => clearTimeout(timer)
    }
  }, [showOfflineToast, dismissOfflineToast])

  if (!showOfflineToast || updateAvailable) return null

  return (
    <Toast onDismiss={dismissOfflineToast}><Icon name="check" />Ready for offline use</Toast>
  )
}

function SlowConnectionIndicator() {
  const isSlowConnection = useAppStore((state) => state.isSlowConnection)
  const showSlowToast = useAppStore((state) => state.showSlowToast)
  const setSlowConnectionOverride = useAppStore((state) => state.setSlowConnectionOverride)
  const dismissSlowToast = useAppStore((state) => state.dismissSlowToast)

  useEffect(() => {
    if (showSlowToast) {
      const timer = setTimeout(() => dismissSlowToast(), 8000)
      return () => clearTimeout(timer)
    }
  }, [showSlowToast, dismissSlowToast])

  if (!showSlowToast || !isSlowConnection) return null

  return (
    <Toast onDismiss={dismissSlowToast}>
      Slow network, images are off
      <button type="button" onClick={() => setSlowConnectionOverride(true)} className="min-h-11 px-2 font-bold underline whitespace-nowrap">Load anyway</button>
    </Toast>
  )
}

function App() {
  const init = useAppStore((state) => state.init)
  const loading = useAppStore((state) => state.loading)
  const error = useAppStore((state) => state.error)
  const selectedCard = useAppStore((state) => state.selectedCard)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const setSlowConnection = useAppStore((state) => state.setSlowConnection)
  const setOfflineReady = useAppStore((state) => state.setOfflineReady)
  const [loadingMsgIdx, setLoadingMsgIdx] = useState(0)

  const {
    offlineReady: [offlineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  const [dbChanged, setDbChanged] = useState(false)

  // Code-only updates apply silently; only prompt when the new build ships a different DB
  useEffect(() => {
    if (!needRefresh) return
    fetch('/db-version.txt', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((hash) => (hash.trim() === __DB_HASH__ ? updateServiceWorker(true) : setDbChanged(true)))
      .catch(() => setDbChanged(true)) // can't tell (offline etc.) — fall back to asking
  }, [needRefresh, updateServiceWorker])

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    if (offlineReady) setOfflineReady(true)
  }, [offlineReady, setOfflineReady])

  useEffect(() => {
    // Network Information API: Chromium only, not in TS's DOM types
    const conn = (navigator as Navigator & { connection?: EventTarget & { effectiveType?: string; downlink: number } }).connection
    if (!conn) return
    const checkSlow = () => {
      const slow = conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.downlink < 0.5
      setSlowConnection(slow)
    }
    checkSlow()
    conn.addEventListener('change', checkSlow)
    return () => conn.removeEventListener('change', checkSlow)
  }, [setSlowConnection])

  // Rotate loading messages — cycle through but stop at last one
  useEffect(() => {
    if (!loading) return
    const interval = setInterval(() => {
      setLoadingMsgIdx((i) => Math.min(i + 1, loadingMessages.length - 1))
    }, 800)
    return () => clearInterval(interval)
  }, [loading])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0f1117] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <img src="/loading-logo.webp" alt="" className="w-10 opacity-50 dark:invert animate-spin" />
          <div className="text-slate-600 dark:text-[#94a3b8] text-sm font-medium transition-opacity duration-300" key={loadingMsgIdx}>
            {loadingMessages[loadingMsgIdx]}
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0f1117] flex items-center justify-center px-4">
        <div className="bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a] rounded-2xl p-6 max-w-md w-full">
          <div className="text-red-700 dark:text-red-400 font-bold mb-2">Failed to load</div>
          <div className="text-slate-600 dark:text-[#94a3b8] text-sm">{error}</div>
        </div>
      </div>
    )
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-50 dark:bg-[#0f1117] text-slate-900 dark:text-[#e2e8f0] flex flex-col overflow-clip">
        <UpdateBanner needRefresh={needRefresh && dbChanged} onUpdate={updateServiceWorker} />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<CardGrid />} />
            <Route path="/c/:id" element={<CardDetail />} />
            <Route path="/card/:id" element={<CardDetail />} />
            <Route path="/deck" element={<DeckPage />} />
            <Route path="/prices" element={<PricesPage />} />
          </Route>
        </Routes>
        {selectedCard && (
          <CardModal cardId={selectedCard.id} artLanguage={selectedCard.artLanguage} onClose={() => setSelectedCard(null)} />
        )}
        <SlowConnectionIndicator />
        <OfflineIndicator updateAvailable={needRefresh} />
      </div>
    </BrowserRouter>
  )
}

export default App
