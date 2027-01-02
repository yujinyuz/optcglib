import { memo, useRef, useCallback, useState, useEffect } from 'react'
import { useAppStore } from '../store'
import CardCard from './CardCard'
import SkeletonCard from './SkeletonCard'
import { QuickFilters } from './FilterBar'
import { getNextArt } from '../lib/art'
import { button, muted, page } from '../lib/ui'
import type { Card } from '../types'
import { EmptyState, Icon, Loading } from './ui'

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
const CardTile = memo(function CardTile({ card }: { card: Card }) {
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
          <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 dark:bg-[#2e303a] text-slate-700 dark:text-[#cbd5e1] group-hover/swap:bg-slate-200 dark:group-hover/swap:bg-[#3a3d4a] transition-colors"><Icon name="swap" className="rotate-90" /></span>
        </button>
      )}
    </div>
  )
})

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
    <div className={page}>
      <QuickFilters />

      <p className={`mb-3 text-sm ${muted}`}>
        {searchLoading && cards.length === 0 ? 'Searching…' : (
          <><span className="font-bold tabular-nums text-slate-900 dark:text-white">{totalCards.toLocaleString()}</span> {totalCards === 1 ? 'card' : 'cards'}</>
        )}
      </p>
      {renderCardGrid(cards)}

      {cards.length === 0 && !searching && (
        <EmptyState action={<button type="button" className={button} onClick={() => useAppStore.getState().resetFilters()}>Clear search and filters</button>}>
          No cards match your search and filters.
        </EmptyState>
      )}

      {hasMore && (
        <InfiniteScrollSentinel
          enabled={hasMore && !searching}
          onIntersect={() => loadMore()}
        />
      )}

      {searching && cards.length > 0 && <Loading label="Loading more…" />}
    </div>
  )
}
