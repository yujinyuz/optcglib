import { useRef, useCallback, useState, useEffect } from 'react'
import { useAppStore } from '../store'
import CardCard from './CardCard'
import SkeletonCard from './SkeletonCard'
import { QuickFilters } from './FilterBar'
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

/** Individual card tile wrapper — fades in when the card joins the results */
function CardTile({ card }: { card: Card }) {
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
    useAppStore.getState().setSelectedCard(shown)
  }, [shown])

  const switchArt = async () => {
    const next = await getNextArt(shown, useAppStore.getState().preferredLanguage, useAppStore.getState().imageLanguage)
    if (next) setPicked(next)
  }

  return (
    <div className="relative animate-[fadeInUp_150ms_var(--ease-out-quart)_both]">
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
  const loadMore = useAppStore((state) => state.loadMore)
  const filters = useAppStore((state) => state.filters)
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const imageLanguage = useAppStore((state) => state.imageLanguage)

  // The search bar is pinned, so a new search can start deep in the old results
  const lastFiltersRef = useRef(filters)
  useEffect(() => {
    if (lastFiltersRef.current === filters) return
    lastFiltersRef.current = filters
    window.scrollTo(0, 0)
  }, [filters])

  const renderCardGrid = (sectionCards: typeof cards) => (
    <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {sectionCards.map((card) => (
        <CardTile
          // Language in the key resets a tile's picked/alt art, which carries its own text and image
          key={`${card.id}-${preferredLanguage}-${imageLanguage}`}
          card={card}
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
        <span className="text-sm text-slate-600 dark:text-[#94a3b8]">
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
      {renderCardGrid(cards)}

      {cards.length === 0 && !searching && (
        <div className="mt-16 text-center animate-[fadeInUp_200ms_var(--ease-out-quart)_both]">
          <div className="flex justify-center mb-3">
            <svg className="w-12 h-12 text-slate-300 dark:text-[#3a3d4a]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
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
