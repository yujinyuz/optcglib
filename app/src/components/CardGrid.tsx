import { useRef, useCallback, useState, useEffect } from 'react'
import { useAppStore } from '../store'
import CardCard from './CardCard'
import SkeletonCard from './SkeletonCard'
import { QuickFilters } from './FilterBar'
import { prefersReducedMotion } from '../lib/spring'
import { getNextArt } from '../lib/art'
import type { Card } from '../types'

/** Infinite scroll sentinel — triggers loadMore when scrolled into view */
function InfiniteScrollSentinel({ onIntersect, enabled }: { onIntersect: () => void; enabled: boolean }) {
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!enabled) return
    const el = sentinelRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onIntersect()
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [enabled, onIntersect])

  return <div ref={sentinelRef} className="h-4" aria-hidden="true" />
}

/** Individual card tile wrapper — handles View Transition + spring animation */
function CardTile({ card, index }: {
  card: Card
  index: number
}) {
  const tileRef = useRef<HTMLDivElement>(null)
  const useSpring = !prefersReducedMotion()
  const [picked, setPicked] = useState<Card | null>(null)
  const [alt, setAlt] = useState<Card | null>(null)
  const preferAltArt = useAppStore((state) => state.preferAltArt)
  const shown = picked ?? (preferAltArt && alt ? alt : card)

  useEffect(() => {
    if (!preferAltArt || !card.has_parallel || alt) return
    let live = true
    getNextArt(card, useAppStore.getState().preferredLanguage, useAppStore.getState().imageLanguage).then((next) => { if (live) setAlt(next) })
    return () => { live = false }
  }, [card, preferAltArt, alt])

  const handleClick = useCallback(() => {
    const el = tileRef.current?.querySelector('[role="button"]') as HTMLElement | null
    if (el && 'startViewTransition' in document) {
      el.style.viewTransitionName = 'optcg-card-morph'
      useAppStore.getState().setSelectedCard(shown)
      setTimeout(() => { el.style.viewTransitionName = '' }, 500)
    } else {
      useAppStore.getState().setSelectedCard(shown)
    }
  }, [shown])

  const switchArt = async () => {
    const next = await getNextArt(shown, useAppStore.getState().preferredLanguage, useAppStore.getState().imageLanguage)
    if (next) setPicked(next)
  }

  return (
    <div
      ref={tileRef}
      className="relative"
      style={useSpring
        ? { animation: `cardInSpring 200ms var(--ease-spring-default) ${Math.min(index * 16, 250)}ms both` }
        : undefined}
    >
      <CardCard
        card={shown}
        onOpen={handleClick}
        gridTile
      />
      {card.has_parallel && (
        <button
          type="button"
          onClick={switchArt}
          className="absolute bottom-0 right-0 z-20 w-11 h-11 rounded-xl group/swap flex items-center justify-center active:scale-95"
          aria-label={`Switch art for ${card.name}`}
          title="Switch art"
        >
          <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 dark:bg-[#2e303a] text-sm font-bold text-slate-700 dark:text-[#cbd5e1] group-hover/swap:bg-slate-200 dark:group-hover/swap:bg-[#3a3d4a] transition-colors">⇄</span>
        </button>
      )}
    </div>
  )
}

export default function CardGrid() {
  const cards = useAppStore((state) => state.cards)
  const totalCards = useAppStore((state) => state.totalCards)
  const hasMore = useAppStore((state) => state.hasMore)
  const searching = useAppStore((state) => state.searching)
  const searchLoading = useAppStore((state) => state.searchLoading)
  const lastSearchWasAppend = useAppStore((state) => state.lastSearchWasAppend)
  const loadMore = useAppStore((state) => state.loadMore)
  const filters = useAppStore((state) => state.filters)
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const [resultKey, setResultKey] = useState('0')
  const [countPulse, setCountPulse] = useState(false)
  const reducedMotion = prefersReducedMotion()
  const wasSearchingRef = useRef(false)
  useEffect(() => {
    if (!searching && wasSearchingRef.current && !lastSearchWasAppend) {
      setTimeout(() => {
        setResultKey((k) => String(Number(k) + 1))
        if (!reducedMotion) {
          setCountPulse(true)
          setTimeout(() => setCountPulse(false), 300)
        }
      }, 0)
    }
    wasSearchingRef.current = searching
  }, [searching, reducedMotion, lastSearchWasAppend])

  // The search bar is pinned, so a new search can start deep in the old results
  const lastFiltersRef = useRef(filters)
  useEffect(() => {
    if (lastFiltersRef.current === filters) return
    lastFiltersRef.current = filters
    window.scrollTo(0, 0)
  }, [filters])

  const renderCardGrid = (sectionCards: typeof cards) => (
    <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {sectionCards.map((card, i) => (
        <CardTile
          // Language in the key resets a tile's picked/alt art, which carries its own text and image
          key={`${card.id}-${preferredLanguage}-${imageLanguage}`}
          card={card}
          index={i}
        />
      ))}
      {searching && sectionCards.length === 0 && Array.from({ length: 12 }, (_, i) => (
        <SkeletonCard key={`skeleton-${i}`} />
      ))}
    </div>
  )

  return (
    <div className="px-4 sm:px-6 py-4">
      <QuickFilters />

      <div className="flex items-center justify-between mb-3">
        <span className={`text-sm text-slate-600 dark:text-[#94a3b8] transition-all ${countPulse && !reducedMotion ? 'scale-110' : 'scale-100'}`} style={{ transition: 'transform 150ms var(--ease-out-quart)' }}>
          {searchLoading && cards.length === 0 ? (
            'Searching...'
          ) : (
            <>
              <span className="text-slate-900 dark:text-white font-medium tabular-nums">{totalCards.toLocaleString()}</span>
              {totalCards === 1 ? ' card' : ' cards'}
            </>
          )}
          </span>
        </div>
      <div key={resultKey} className="animate-[fadeIn_150ms_var(--ease-out-quart)_both]">
        {renderCardGrid(cards)}
      </div>

      {cards.length === 0 && !searching && (
        <div className="mt-16 text-center animate-[fadeInUp_200ms_var(--ease-out-quart)_both]">
          <div className="flex justify-center mb-3">
            <svg className="w-12 h-12 text-slate-300 dark:text-[#3a3d4a] animate-[emptyPulse_3s_ease-in-out_infinite]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <div className="text-slate-500 dark:text-[#64748b] text-sm font-medium">
            No cards match those filters.
          </div>
          <div className="text-slate-400 dark:text-[#4a5568] text-xs mt-1">
            Try broadening your search or{' '}
            <button
              onClick={() => useAppStore.getState().resetFilters()}
              className="text-[#3b82f6] hover:underline font-medium"
            >
              clear all filters
            </button>
            .
          </div>
        </div>
      )}

      {hasMore && (
        <InfiniteScrollSentinel
          enabled={hasMore && !searching}
          onIntersect={() => loadMore()}
        />
      )}

      {searching && cards.length > 0 && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-[#64748b]">
          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Loading more...
        </div>
      )}
    </div>
  )
}
