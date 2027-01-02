import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from 'react'
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { searchHint } from '../lib/searchHint'
import { syncFiltersUrl, useAppStore } from '../store'
import FilterBar from './FilterBar'
import TabBar from './TabBar'
import { Icon, Menu, Modal, SearchField, Segmented, Steps, Switch, Toast } from './ui'
import AboutModal from './AboutModal'
import HelpModal from './HelpModal'

import { prefersReducedMotion } from '../lib/spring'
import { useBackClose } from '../lib/backClose'
import {
  clearInstallPrompt,
  getInstallPrompt,
  subscribeInstallPrompt,
  type InstallPrompt,
} from '../installPrompt'
import { RARITY_SHORT } from '../types'
import { getActiveFilterCount } from '../lib/filters'
import { PAGES, divider, iconButton, menuItem, muted, pill, popover, primaryButton, textButton } from '../lib/ui'

function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function getAndroidInstallGuide() {
  const ua = navigator.userAgent

  if (/Firefox\//i.test(ua)) {
    return [
      'Tap the ⋮ menu in the top-right corner',
      'Tap "Install"',
      'Tap "Add" to confirm',
    ]
  }

  if (/SamsungBrowser\//i.test(ua)) {
    return [
      'Tap the ≡ menu in the bottom-right corner',
      'Tap "Add page to"',
      'Choose "Home screen"',
    ]
  }

  return [
    'Tap the ⋮ menu in your browser',
    'Tap "Install app"',
    'Tap "Install" to confirm',
  ]
}

const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

// ── Settings ─────────────────────────────────────────────────────

function SettingRow({ label, sub, children }: { label: string; sub?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-3 min-h-12 sm:min-h-11 pr-3 text-sm ${sub ? `pl-6 ${muted}` : 'pl-3'}`}>
      <span>{label}</span>
      {children}
    </div>
  )
}

const LANGUAGES = [
  { value: 'english' as const, label: 'EN', title: 'English' },
  { value: 'japanese' as const, label: 'JP', title: 'Japanese' },
]

function installSteps() {
  if (isIOSDevice()) {
    return [
      <>Tap the <strong>Share</strong> button <Icon name="share" className="inline -mt-1" /> in Safari</>,
      <>Scroll down and tap <strong>“Add to Home Screen”</strong></>,
      <>Tap <strong>“Add”</strong> to confirm</>,
    ]
  }
  if (navigator.maxTouchPoints > 0) return getAndroidInstallGuide()
  return [
    <>Click the <strong>install icon</strong> in the address bar (or open the <strong>⋮</strong> menu)</>,
    <>Select <strong>“Install app”</strong> or <strong>“Add to Home Screen”</strong></>,
    <>Click <strong>“Install”</strong> to confirm</>,
  ]
}

function SettingsMenu({ deferredPrompt, onInstall, installSuccess }: {
  deferredPrompt: InstallPrompt | null
  onInstall: () => void
  installSuccess: boolean
}) {
  const [dialog, setDialog] = useState<'install' | 'help' | 'about' | null>(null)
  const [installDismissed, setInstallDismissed] = useState(false)
  const loadExternalImages = useAppStore((state) => state.loadExternalImages)
  const setLoadExternalImages = useAppStore((state) => state.setLoadExternalImages)
  const preferAltArt = useAppStore((state) => state.preferAltArt)
  const setPreferAltArt = useAppStore((state) => state.setPreferAltArt)
  const setShowCardText = useAppStore((state) => state.setShowCardText)
  const showCardText = useAppStore((state) => state.showCardText)
  const isSlowConnection = useAppStore((state) => state.isSlowConnection)
  const slowConnectionOverride = useAppStore((state) => state.slowConnectionOverride)
  const setSlowConnectionOverride = useAppStore((state) => state.setSlowConnectionOverride)
  const theme = useAppStore((state) => state.theme)
  const toggleTheme = useAppStore((state) => state.toggleTheme)
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const setPreferredLanguage = useAppStore((state) => state.setPreferredLanguage)
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const setImageLanguage = useAppStore((state) => state.setImageLanguage)
  const closeDialog = useCallback(() => setDialog(null), [])

  const handleInstall = () => {
    if (isIOSDevice() || !deferredPrompt) return setDialog('install')
    onInstall()
    setInstallDismissed(true)
  }

  return (
    <>
      <Menu label="Settings" icon="settings" buttonClass={iconButton} className="w-68 text-slate-900 dark:text-white">
        {(close) => (
          <>
            <SettingRow label="Language">
              <Segmented label="Language" value={preferredLanguage} options={LANGUAGES} onChange={setPreferredLanguage} />
            </SettingRow>
            <SettingRow label="Theme">
              <Segmented
                label="Theme"
                value={theme === 'dark' ? 'dark' : 'light'}
                options={[
                  { value: 'light', label: <Icon name="sun" />, title: 'Light' },
                  { value: 'dark', label: <Icon name="moon" />, title: 'Dark' },
                ]}
                onChange={(next) => { if (next !== theme) toggleTheme() }}
              />
            </SettingRow>
            <div className={divider} />
            <SettingRow label={isSlowConnection && !slowConnectionOverride && loadExternalImages ? 'Card images (slow network)' : 'Card images'}>
              <Switch
                label="Card images"
                checked={loadExternalImages}
                onChange={(next) => {
                  setLoadExternalImages(next)
                  if (next && isSlowConnection) setSlowConnectionOverride(true)
                }}
              />
            </SettingRow>
            {loadExternalImages && (
              <>
                <SettingRow sub label="Card art">
                  <Segmented label="Card art" value={imageLanguage} options={LANGUAGES} onChange={setImageLanguage} />
                </SettingRow>
                <SettingRow sub label="Show Parallel by default">
                  <Switch label="Show Parallel by default" checked={preferAltArt} onChange={setPreferAltArt} />
                </SettingRow>
                <SettingRow sub label="Show card text">
                  <Switch label="Show card text" checked={showCardText} onChange={setShowCardText} />
                </SettingRow>
              </>
            )}
            <div className={divider} />
            {!isStandaloneMode() && (installSuccess ? (
              <div className={`${menuItem} text-green-700 dark:text-green-400`}><Icon name="check" />Installed</div>
            ) : (
              <button type="button" className={menuItem} disabled={installDismissed} onClick={() => { close(); handleInstall() }}>
                <Icon name="phone" />{installDismissed ? 'Install canceled' : 'Install app'}
              </button>
            ))}
            <button type="button" className={menuItem} onClick={() => { close(); setDialog('help') }}><Icon name="help" />Help & guide</button>
            <button type="button" className={menuItem} onClick={() => { close(); setDialog('about') }}><Icon name="info" />About this app</button>
            <a className={menuItem} href="https://ko-fi.com/yujinyuz" target="_blank" rel="noopener noreferrer" onClick={close}><Icon name="external" />Support on Ko-fi</a>
          </>
        )}
      </Menu>
      <AboutModal isOpen={dialog === 'about'} onClose={closeDialog} />
      <HelpModal isOpen={dialog === 'help'} onClose={closeDialog} />
      <Modal isOpen={dialog === 'install'} onClose={closeDialog} title="Install app"><Steps items={installSteps()} /></Modal>
    </>
  )
}

const RECENT_KEY = 'optcg-recent-searches'

function TopSearchBar() {
  const searchInput = useAppStore((state) => state.searchInput)
  const setSearchInput = useAppStore((state) => state.setSearchInput)
  const setSearchFilter = useAppStore((state) => state.setSearchFilter)
  const searchLoading = useAppStore((state) => state.searchLoading)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [active, setActive] = useState(-1) // highlighted recent search, -1 = none

  const handleChange = useCallback((value: string) => {
    setActive(-1)
    setSearchInput(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      // Skip if the box was reset meanwhile (logo click, chip ✕), or the old text would come back
      if (useAppStore.getState().searchInput !== value) return
      setSearchFilter(value)
    }, 300)
  }, [setSearchInput, setSearchFilter])

  const [focused, setFocused] = useState(false)
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') } catch { return [] }
  })
  // Saved on blur (Enter blurs too), so half-typed debounce states don't pile up
  const saveRecent = (term: string) => {
    term = term.trim()
    if (!term) return
    const next = [term, ...recent.filter((t) => t !== term)].slice(0, 8)
    setRecent(next)
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  }
  const q = searchInput.trim().toLowerCase()
  const suggestions = focused ? recent.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q) : []

  const pick = (term: string) => {
    setSearchInput(term)
    setSearchFilter(term)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (suggestions[active]) pick(suggestions[active])
      else e.currentTarget.blur() // hides the phone keyboard
    } else if (suggestions.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault() // keeps the text cursor in place
      const last = suggestions.length - 1
      if (e.key === 'ArrowDown') setActive(active >= last ? -1 : active + 1)
      else setActive(active < 0 ? last : active - 1)
    }
  }

  return (
    <div className="relative order-last basis-full sm:order-none sm:basis-0 sm:flex-1 min-w-0 max-w-2xl">
      <SearchField
        aria-label="Search cards"
        placeholder={searchHint}
        value={searchInput}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
        aria-controls="recent-searches"
        aria-activedescendant={suggestions[active] ? `recent-search-${active}` : undefined}
        onFocus={() => { setActive(-1); setFocused(true) }}
        onBlur={() => { setFocused(false); saveRecent(useAppStore.getState().searchInput) }}
        busy={searchLoading}
        onClear={searchInput ? () => handleChange('') : undefined}
      />
      {suggestions.length > 0 && (
        <ul
          id="recent-searches"
          role="listbox"
          aria-label="Recent searches"
          className={`absolute left-0 right-0 top-full z-50 mt-1 py-1 max-h-[50vh] overflow-y-auto animate-[modalOverlayIn_100ms_var(--ease-out-quart)] ${popover}`}
        >
          {suggestions.map((term, i) => (
            <li key={term} role="presentation">
              <button
                type="button"
                id={`recent-search-${i}`}
                role="option"
                aria-selected={i === active}
                ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                // mousedown + preventDefault keeps focus on the input until the pick is applied
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(term)
                }}
                className={`${menuItem} ${i === active ? 'bg-slate-100 dark:bg-[#25283a]' : ''}`}
              >
                <Icon name="history" className={muted} />
                <span className="truncate">{term}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Format helpers for ActiveFilterChips ─────────────────────────

function formatPowerValue(value: number | null): string {
  if (value == null) return ''
  return value >= 1000 ? `${value / 1000}k` : String(value)
}

function formatCostValue(value: number | null): string {
  return value != null ? String(value) : ''
}

function formatRangeLabel(min: number | null, max: number | null, defaultMin: string, defaultMax: string): string {
  const minStr = min != null ? String(min) : defaultMin
  const maxStr = max != null ? String(max) : defaultMax
  return `${minStr}–${maxStr}`
}

/** Active filter chips shown below navbar */
function ActiveFilterChips() {
  const filters = useAppStore((state) => state.filters)
  const setFilters = useAppStore((state) => state.setFilters)
  const resetFilters = useAppStore((state) => state.resetFilters)
  const activeFilterCount = getActiveFilterCount(filters)

  const currentChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = []

    if (filters.search) {
      chips.push({
        key: 'search',
        label: `"${filters.search}"`,
        onRemove: () => { setFilters({ search: '' }); useAppStore.getState().setSearchInput('') },
      })
    }

    // Colors and categories have no chip: their pills are always on screen (QuickFilters or the docked panel)

    filters.rarities.forEach((r) => chips.push({
      key: `rarity-${r}`,
      label: RARITY_SHORT[r] || r,
      onRemove: () => setFilters({ rarities: filters.rarities.filter((v) => v !== r) }),
    }))

    filters.attributes.forEach((a) => chips.push({
      key: `attr-${a}`,
      label: a,
      onRemove: () => setFilters({ attributes: filters.attributes.filter((v) => v !== a) }),
    }))

    filters.sets.forEach((s) => chips.push({
      key: `set-${s}`,
      label: s,
      onRemove: () => setFilters({ sets: filters.sets.filter((v) => v !== s) }),
    }))

    if (filters.blockMin != null || filters.blockMax != null) {
      const label = formatRangeLabel(filters.blockMin, filters.blockMax, '1', '5')
      chips.push({ key: 'block', label: `Block ${label}`, onRemove: () => setFilters({ blockMin: null, blockMax: null }) })
    }

    if (filters.costMin != null || filters.costMax != null) {
      const min = formatCostValue(filters.costMin) || '0'
      const max = formatCostValue(filters.costMax) || '10'
      chips.push({ key: 'cost', label: `Cost ${min}–${max}`, onRemove: () => setFilters({ costMin: null, costMax: null }) })
    }

    if (filters.powerMin != null || filters.powerMax != null) {
      const min = formatPowerValue(filters.powerMin) || '0'
      const max = formatPowerValue(filters.powerMax) || '13k'
      chips.push({ key: 'power', label: `Power ${min}–${max}`, onRemove: () => setFilters({ powerMin: null, powerMax: null }) })
    }

    if (filters.counterMin != null || filters.counterMax != null) {
      const min = formatPowerValue(filters.counterMin) || '0'
      const max = formatPowerValue(filters.counterMax) || '2k'
      chips.push({ key: 'counter', label: `Counter ${min}–${max}`, onRemove: () => setFilters({ counterMin: null, counterMax: null }) })
    }

    return chips
  }, [filters, setFilters])

  if (currentChips.length === 0) return null

  return (
    <div className="shrink-0 border-b border-slate-200 dark:border-[#2e303a] px-4 sm:px-6 py-1.5">
      <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {currentChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            aria-pressed
            onClick={chip.onRemove}
            className={`${pill} animate-[chipIn_180ms_var(--ease-out-quart)_both]`}
          >
            {chip.label}
            <Icon name="close" size="w-3 h-3" />
          </button>
        ))}
        {activeFilterCount > 1 && (
          <button type="button" onClick={resetFilters} className={`${textButton} shrink-0`}>Clear all</button>
        )}
      </div>
    </div>
  )
}

function InstallBanner({ deferredPrompt, onInstall }: {
  deferredPrompt: InstallPrompt | null
  onInstall: () => void
}) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      const ts = localStorage.getItem('optcg-install-banner-dismissed')
      if (ts && Date.now() - Number(ts) < DISMISS_COOLDOWN_MS) return true
    } catch { /* localStorage unavailable */ }
    return false
  })
  const [closing, setClosing] = useState(false)
  const reducedMotion = prefersReducedMotion()

  const handleDismiss = useCallback(() => {
    try {
      localStorage.setItem('optcg-install-banner-dismissed', String(Date.now()))
    } catch { /* localStorage unavailable */ }
    setClosing(true)
    setTimeout(() => { setDismissed(true); setClosing(false) }, reducedMotion ? 100 : 200)
  }, [reducedMotion])

  if (isStandaloneMode() || isIOSDevice() || !deferredPrompt || dismissed) return null

  return (
    <div
      className="fixed bottom-[var(--tab-bar)] inset-x-0 z-[15] sm:hidden"
      style={{
        transform: closing ? 'translateY(100%)' : 'translateY(0)',
        transition: `transform ${reducedMotion ? 100 : 200}ms var(--ease-out-quart)`,
      }}
    >
      <div className="bg-white dark:bg-[#1a1d2e] border-t border-slate-200 dark:border-[#2e303a] shadow-[0_-2px_10px_rgba(0,0,0,0.08)] dark:shadow-[0_-2px_10px_rgba(0,0,0,0.3)]">
        <div className="flex items-center gap-3 px-4 py-3">
          <img
            src="/android-chrome-192x192.png"
            alt=""
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
              Install OPTCG Lib
            </div>
            <div className="text-xs text-slate-600 dark:text-[#94a3b8] leading-tight mt-0.5">
              Browse cards offline
            </div>
          </div>
          <button type="button" onClick={onInstall} className={primaryButton}>Install</button>
          <button type="button" onClick={handleDismiss} className={iconButton} aria-label="Dismiss"><Icon name="close" /></button>
        </div>
      </div>
    </div>
  )
}

const navItem = 'h-11 sm:h-9 items-center gap-1.5 px-2.5 text-sm font-medium text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#25283a] aria-[current=page]:text-[#2563eb] dark:aria-[current=page]:text-[#60a5fa] rounded-lg active:scale-95 transition-all'

export default function Layout() {
  const navigate = useNavigate()
  // The grid search/filters don't apply on these pages
  const { pathname } = useLocation()
  const hideFilters = ['/deck', '/prices'].includes(pathname)
  // Only the grid has results to show beside the panel
  const docked = pathname === '/'
  const filters = useAppStore((state) => state.filters)
  const resetFilters = useAppStore((state) => state.resetFilters)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarClosing, setSidebarClosing] = useState(false)
  const [dragOffset, setDragOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPrompt | null>(() => getInstallPrompt())
  const [installSuccess, setInstallSuccess] = useState(false)
  const dragOffsetRef = useRef(0)
  const reducedMotion = prefersReducedMotion()
  const dragStartRef = useRef<number | null>(null)

  // ── Install prompt lifecycle ──────────────────────────────────
  useEffect(() => subscribeInstallPrompt(setDeferredPrompt), [])

  const showInstalled = useCallback(() => {
    setInstallSuccess(true)
    setTimeout(() => setInstallSuccess(false), 4000)
  }, [])

  useEffect(() => {
    window.addEventListener('appinstalled', showInstalled)
    return () => window.removeEventListener('appinstalled', showInstalled)
  }, [showInstalled])

  const handleInstall = useCallback(async () => {
    if (!deferredPrompt) return
    try {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice ?? { outcome: 'dismissed' }
      if (outcome === 'accepted') showInstalled()
    } catch {
      // prompt() failed — user can retry from settings
    }
    clearInstallPrompt()
  }, [deferredPrompt, showInstalled])

  // ── Sidebar events ────────────────────────────────────────────
  useEffect(() => {
    const handleClose = () => { setSidebarClosing(true); setTimeout(() => { setSidebarOpen(false); setSidebarClosing(false) }, reducedMotion ? 100 : 200) }
    window.addEventListener('optcg-close-sidebar', handleClose)
    return () => window.removeEventListener('optcg-close-sidebar', handleClose)
  }, [reducedMotion])

  useBackClose(sidebarOpen && !sidebarClosing, () => window.dispatchEvent(new CustomEvent('optcg-close-sidebar')))

  // ── Page switches ─────────────────────────────────────────────
  // The card list keeps its place while its filters stay the same; other pages start at the top
  const gridPlace = useRef<{ y: number; filters: typeof filters } | null>(null)
  const goTo = (path: string) => {
    if (path === pathname) return window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
    if (pathname === '/') gridPlace.current = { y: window.scrollY, filters }
    navigate(path)
  }
  const navigationType = useNavigationType()
  useLayoutEffect(() => {
    if (navigationType === 'POP') return // the browser restores these
    const place = pathname === '/' ? gridPlace.current : null
    window.scrollTo(0, place && place.filters === useAppStore.getState().filters ? place.y : 0)
  }, [pathname, navigationType])

  // Filters live in the store; going Back can bring up a URL with older ones
  useEffect(() => {
    syncFiltersUrl()
    window.addEventListener('popstate', syncFiltersUrl)
    return () => window.removeEventListener('popstate', syncFiltersUrl)
  }, [pathname])

  // Prevent browser pull-to-refresh when filter panel is open on mobile
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overscrollBehavior = 'none'
      return () => { document.body.style.overscrollBehavior = '' }
    }
  }, [sidebarOpen])

  const duration = reducedMotion ? 100 : 200
  const dismissThreshold = 80
  const activeFilterCount = getActiveFilterCount(filters)

  const handleDragStart = (clientY: number) => {
    if (!sidebarOpen || sidebarClosing) return
    setIsDragging(true)
    dragStartRef.current = clientY
  }

  const handleDragMove = (clientY: number) => {
    if (dragStartRef.current === null || !sidebarOpen || sidebarClosing) return
    const delta = clientY - dragStartRef.current
    if (delta > 0) {
      const offset = Math.min(delta, 150)
      dragOffsetRef.current = offset
      setDragOffset(offset)
    }
  }

  const handleDragEnd = () => {
    if (dragStartRef.current === null) return
    setIsDragging(false)
    if (dragOffsetRef.current >= dismissThreshold) {
      setSidebarClosing(true)
      setTimeout(() => { setSidebarOpen(false); setSidebarClosing(false); setDragOffset(0); dragOffsetRef.current = 0 }, duration)
    } else {
      setDragOffset(0)
      dragOffsetRef.current = 0
    }
    dragStartRef.current = null
  }

  return (
    <div className="flex-1 flex h-screen overflow-clip">
      {/* Overlay backdrop */}
      {sidebarOpen && (
        <div
          className={`fixed inset-0 z-30 bg-black/40 ${docked ? 'lg:hidden' : ''}`}
          onClick={() => { setSidebarClosing(true); setTimeout(() => { setSidebarOpen(false); setSidebarClosing(false) }, duration) }}
          style={{ animation: `${sidebarClosing ? 'modalOverlayOut' : 'modalOverlayIn'} ${duration}ms var(--ease-out-quart) forwards` }}
        />
      )}

      {/* Main area: fixed navbar + scrollable content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Navbar. Pinned where it holds the search; on phones the logo row scrolls off and the search row stays. */}
        <header
          className={`shrink-0 border-b border-slate-200 dark:border-[#2e303a] bg-slate-50 dark:bg-[#0f1117] px-4 sm:px-6 py-2 sm:py-0 sm:h-16 sm:flex sm:items-center ${
            hideFilters ? '' : 'sticky -top-[52px] sm:top-0 z-[25]'
          }`}
        >
          <div className="flex flex-1 min-w-0 flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-2 sm:gap-x-6">
            <button
              type="button"
              className="shrink-0 h-11 flex flex-col items-center justify-center rounded-lg cursor-pointer"
              onClick={() => {
                navigate('/')
                resetFilters()
                setSelectedCard(null)
              }}
              aria-label="Home, clear search and filters"
            >
              <img src="/logo-op.png" alt="" className="h-5 w-auto dark:hidden" />
              <img src="/logo-op-white.png" alt="" className="h-5 w-auto hidden dark:block" />
              <span className="mt-1 text-[10px] font-semibold leading-none text-slate-600 dark:text-[#94a3b8]">Offline Library</span>
            </button>
            {!hideFilters && <TopSearchBar />}
            <nav className="flex items-center gap-0.5 shrink-0">
              {!hideFilters && <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className={`hidden sm:flex ${docked ? 'lg:hidden' : ''} ${navItem}`}
                aria-label="Filters"
                title="Filters"
              >
                <Icon name="filter" /><span className="hidden md:inline">Filters</span>
              </button>}
              {PAGES.map(({ path, label, icon }) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => goTo(path)}
                  className={`hidden sm:flex ${navItem}`}
                  aria-current={pathname === path ? 'page' : undefined}
                  aria-label={label}
                  title={label}
                >
                  <Icon name={icon} /><span className="hidden md:inline">{label}</span>
                </button>
              ))}
              <SettingsMenu deferredPrompt={deferredPrompt} onInstall={handleInstall} installSuccess={installSuccess} />
            </nav>
          </div>
        </header>

        {/* The document scrolls; overflow here or hidden above would break sticky children */}
        <div className="flex-1 flex min-w-0">
        {/* Filter panel: bottom sheet on mobile, right drawer on tablets, docked beside the grid from lg up */}
        <aside
          className={`fixed z-30 bg-white dark:bg-[#1a1d2e] border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-[#2e303a] overflow-y-auto overscroll-y-none shadow-xl inset-x-0 bottom-0 sm:inset-y-0 sm:inset-x-auto sm:top-0 sm:right-0 sm:bottom-0 sm:w-80 sm:h-screen rounded-t-2xl sm:rounded-none max-h-[70vh] sm:max-h-none ${
            docked ? 'lg:visible lg:sticky lg:top-16 lg:right-auto lg:bottom-auto lg:z-10 lg:w-72 lg:shrink-0 lg:self-start lg:h-[calc(100vh-4rem)] lg:translate-x-0! lg:transition-none! lg:border-l-0 lg:border-r lg:shadow-none' : ''
          } ${sidebarOpen ? '' : 'invisible'} ${
            sidebarClosing
              ? 'translate-y-full sm:translate-x-full sm:translate-y-0'
              : sidebarOpen
                ? 'translate-y-0 sm:translate-x-0 sm:translate-y-0'
                : 'translate-y-full sm:translate-x-full sm:translate-y-0'
          }`}
          style={{
            transition: isDragging ? 'none' : `translate ${duration}ms var(--ease-out-quart), transform ${duration}ms var(--ease-out-quart)`,
            transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
          }}
        >
          <div className="sticky top-0 z-10 border-b border-slate-200 bg-white p-4 dark:border-[#2e303a] dark:bg-[#1a1d2e]">
            {/* Mobile drag handle */}
            <div
              className="flex justify-center mb-4 sm:hidden cursor-grab active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
                handleDragStart(e.clientY)
              }}
              onPointerMove={(e) => handleDragMove(e.clientY)}
              onPointerUp={handleDragEnd}
              onLostPointerCapture={handleDragEnd}
            >
              <div
                className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-[#3a3d4a] transition-colors duration-150"
                style={{
                  backgroundColor: dragOffset > 20
                    ? `rgba(59, 130, 246, ${Math.min(dragOffset / dismissThreshold, 1)})`
                    : undefined,
                }}
              />
            </div>
            {dragOffset > 20 && (
              <div
                className="text-center text-xs text-slate-600 dark:text-[#94a3b8] -mt-2 mb-2 sm:hidden transition-opacity"
                style={{ opacity: Math.min((dragOffset - 20) / 40, 1) }}
              >
                Swipe down to close
              </div>
            )}

            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold leading-tight text-slate-900 dark:text-white">Filters</h2>
                <div className="mt-1 text-xs text-slate-600 dark:text-[#94a3b8]">
                  {activeFilterCount === 0 ? 'Browse all cards' : `${activeFilterCount} active ${activeFilterCount === 1 ? 'filter' : 'filters'}`}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {activeFilterCount > 0 && (
                  <button type="button" onClick={resetFilters} className={textButton}>Clear all</button>
                )}
                <button
                  onClick={() => { setSidebarClosing(true); setTimeout(() => { setSidebarOpen(false); setSidebarClosing(false) }, duration) }}
                  aria-label="Close filters"
                  className={`${iconButton} ${docked ? 'lg:hidden' : ''}`}
                >
                  <Icon name="close" />
                </button>
              </div>
            </div>
          </div>

          <div className="px-4">
            <FilterBar docked={docked} />
          </div>
        </aside>
          <main className="flex-1 min-w-0 pb-[var(--tab-bar)]">
            {!hideFilters && <ActiveFilterChips />}
            <Outlet />
          </main>
        </div>

        {/* Phones: pages and filters within thumb reach, in place of the navbar buttons */}
        <TabBar pathname={pathname} goTo={goTo} onFilters={docked ? () => setSidebarOpen(true) : undefined} filterCount={activeFilterCount} />
      </div>

      {/* Android install banner — proactive prompt for mobile browsers */}
      <InstallBanner deferredPrompt={deferredPrompt} onInstall={handleInstall} />

      {installSuccess && <Toast><Icon name="check" />Installed. Find it on your home screen.</Toast>}
    </div>
  )
}
