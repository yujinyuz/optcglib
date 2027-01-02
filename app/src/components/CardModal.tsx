import { useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '../store'
import { prefersReducedMotion } from '../lib/spring'
import { baseOf } from '../lib/deck'
import { useCardData } from '../lib/useCardData'
import { useBackClose } from '../lib/backClose'
import { useDialogFocus } from '../lib/dialogFocus'
import { button } from '../lib/ui'
import CardDetailContent from './CardDetailContent'
import DeckStepper from './DeckStepper'
import { EmptyState, Icon, Loading } from './ui'

const barButton = 'w-12 h-11 shrink-0 flex items-center justify-center rounded-lg text-slate-700 dark:text-[#cbd5e1] active:bg-slate-200 dark:active:bg-[#25283a] disabled:opacity-30 transition-colors touch-manipulation'

interface CardModalProps {
  cardId: string
  artLanguage?: 'english' | 'japanese'
  onClose: () => void
}

export default function CardModal({ cardId, artLanguage, onClose }: CardModalProps) {
  const [closing, setClosing] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; at: number; offset: number; active: boolean } | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const slideFrom = useRef(0) // side the next card enters from: 1 right, -1 left, 0 no slide
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  const cards = useAppStore((state) => state.cards)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const search = useAppStore((state) => state.filters.search)
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const imageSetting = useAppStore((state) => state.imageLanguage)
  const imageLanguage = artLanguage ?? imageSetting
  const loadExternalImages = useAppStore((state) => state.loadExternalImages)
  const isSlowConnection = useAppStore((state) => state.isSlowConnection)
  const slowConnectionOverride = useAppStore((state) => state.slowConnectionOverride)
  const showImages = loadExternalImages && (!isSlowConnection || slowConnectionOverride)
  const reducedMotion = prefersReducedMotion()

  // The grid lists base ids; an alt art (OP01-001_p1) still sits at its base card's place
  const baseId = baseOf(cardId)
  const currentIndex = cards.findIndex((c) => c.id === baseId)
  const hasPrev = currentIndex > 0
  const hasNext = currentIndex >= 0 && currentIndex < cards.length - 1

  const goPrev = useCallback(() => {
    if (!hasPrev) return
    slideFrom.current = -1
    setSelectedCard(cards[currentIndex - 1])
  }, [hasPrev, currentIndex, cards, setSelectedCard])

  const goNext = useCallback(() => {
    if (!hasNext) return
    slideFrom.current = 1
    setSelectedCard(cards[currentIndex + 1])
  }, [hasNext, currentIndex, cards, setSelectedCard])

  // Swipe for prev/next: touch only (a mouse drag is text selection), and mostly sideways (not a scroll)
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStart.current
      touchStart.current = null
      if (!start) return
      const dx = e.changedTouches[0].clientX - start.x
      const dy = e.changedTouches[0].clientY - start.y
      if (Math.abs(dx) < 80 || Math.abs(dx) <= Math.abs(dy)) return
      if (dx < 0) goNext()
      else goPrev()
    },
  }

  const { card, cardPacks, cardVariants, bestImageUrl, loading } = useCardData(cardId, preferredLanguage, imageLanguage)

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0
  }, [baseId]) // not on another art of the same card: picking one scrolls by itself

  // Prev/next: the new card enters from the side it came from, once its data is in
  useLayoutEffect(() => {
    const from = slideFrom.current
    slideFrom.current = 0
    if (!from || reducedMotion) return
    bodyRef.current?.animate(
      [{ opacity: 0, transform: `translateX(${from * 24}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 180, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' },
    )
  }, [card, reducedMotion])

  const handleClose = useCallback(() => {
    setClosing(true)
    setTimeout(onClose, reducedMotion ? 100 : 200)
  }, [onClose, reducedMotion])
  useBackClose(true, handleClose, `/c/${cardId}${imageLanguage === 'japanese' ? '?lang=japanese' : ''}`)

  useDialogFocus(dialogRef)

  // Phones: pull the sheet down to close it, from the handle or from the top of the card
  const sheetShown = !!card && !loading
  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheetShown || !sheet) return
    const settle = () => {
      sheet.style.transition = 'transform 200ms var(--ease-out-quart)'
      sheet.style.transform = ''
    }
    const onStart = (e: TouchEvent) => {
      if (drag.current?.active) settle() // a second finger ends the drag
      const scrolled = contentRef.current!.contains(e.target as Node) && contentRef.current!.scrollTop > 0
      const { clientX: x, clientY: y } = e.touches[0]
      drag.current = e.touches.length > 1 || scrolled || window.innerWidth >= 640 ? null : { x, y, at: e.timeStamp, offset: 0, active: false }
    }
    const onMove = (e: TouchEvent) => {
      const d = drag.current
      if (!d) return
      const dy = e.touches[0].clientY - d.y
      if (!d.active) {
        if (dy <= Math.abs(e.touches[0].clientX - d.x)) { drag.current = null; return } // a scroll, or a swipe to the next card
        d.active = true
        touchStart.current = null
        sheet.style.transition = 'none'
      }
      if (e.cancelable) e.preventDefault() // no scroll or pull-to-refresh meanwhile
      d.offset = Math.max(0, dy)
      sheet.style.transform = `translateY(${d.offset}px)`
    }
    const onEnd = (e: TouchEvent) => {
      const d = drag.current
      drag.current = null
      if (!d?.active) return
      const flicked = d.offset > 40 && e.timeStamp - d.at < 250
      if (e.type === 'touchend' && (d.offset > 120 || flicked)) handleClose() // sheetOut carries on from here
      else settle()
    }
    sheet.addEventListener('touchstart', onStart, { passive: true })
    sheet.addEventListener('touchmove', onMove, { passive: false }) // React's own are passive, so can't preventDefault
    sheet.addEventListener('touchend', onEnd)
    sheet.addEventListener('touchcancel', onEnd)
    return () => {
      sheet.removeEventListener('touchstart', onStart)
      sheet.removeEventListener('touchmove', onMove)
      sheet.removeEventListener('touchend', onEnd)
      sheet.removeEventListener('touchcancel', onEnd)
    }
  }, [sheetShown, handleClose])

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') handleClose()
    if (e.key === 'ArrowLeft') goPrev()
    if (e.key === 'ArrowRight') goNext()
  }, [handleClose, goPrev, goNext])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    document.body.style.paddingRight = `${scrollbarWidth}px`
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
  }, [handleKeyDown])

  const overlayStyle = closing
    ? { animation: `modalOverlayOut ${reducedMotion ? 100 : 150}ms var(--ease-out-quart) forwards` }
    : { animation: `modalOverlayIn ${reducedMotion ? 100 : 150}ms var(--ease-out-quart) forwards` }

  let inner: React.ReactNode
  if (loading) {
    inner = <div className="bg-white dark:bg-[#1a1d2e] rounded-2xl px-6"><Loading label="Loading card…" /></div>
  } else if (!card) {
    inner = (
      <div className="bg-white dark:bg-[#1a1d2e] rounded-2xl px-6"><EmptyState action={<button type="button" className={button} onClick={handleClose}>Close</button>}>Card not found.</EmptyState></div>
    )
  } else {
    inner = (
      <>
        {/* Prev arrow */}
        {hasPrev && (
          <button
            onClick={(e) => { e.stopPropagation(); goPrev() }}
            className="hidden sm:block absolute left-4 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-white/90 dark:bg-black/60 text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white shadow-lg hover:scale-105 transition-all touch-manipulation"
            style={{ transition: 'scale 150ms var(--ease-out-quart), box-shadow 150ms var(--ease-out-quart)' }}
            aria-label="Previous card"
          >
            <Icon name="left" size="w-6 h-6" />
          </button>
        )}

        {/* Next arrow */}
        {hasNext && (
          <button
            onClick={(e) => { e.stopPropagation(); goNext() }}
            className="hidden sm:block absolute right-4 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-white/90 dark:bg-black/60 text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white shadow-lg hover:scale-105 transition-all touch-manipulation"
            style={{ transition: 'scale 150ms var(--ease-out-quart), box-shadow 150ms var(--ease-out-quart)' }}
            aria-label="Next card"
          >
            <Icon name="right" size="w-6 h-6" />
          </button>
        )}

        <div
          ref={sheetRef}
          className={`relative w-full max-w-lg h-[calc(100dvh-1.5rem)] sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#1a1d2e] shadow-2xl ${
            closing
              ? 'animate-[sheetOut_200ms_var(--ease-out-quart)_forwards] sm:animate-[modalContentOutSpring_200ms_var(--ease-out-quart)_forwards]'
              : 'animate-[sheetIn_250ms_var(--ease-out-quart)] sm:animate-[modalContentInSpring_250ms_var(--ease-out-quart)]'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="sm:hidden shrink-0 flex justify-center pt-3 pb-1" aria-hidden="true"><div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-[#3a3d4a]" /></div>
        <div
          ref={contentRef}
          className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain"
          {...swipeHandlers}
        >
          {/* Close button */}
          <button
            onClick={handleClose}
            className="hidden sm:flex sticky top-3 mt-3 mr-3 ml-auto -mb-14 z-10 w-11 h-11 rounded-full bg-white/90 dark:bg-black/60 text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white shadow-md hover:shadow-lg hover:scale-105 transition-all items-center justify-center"
            style={{ transition: 'scale 150ms var(--ease-out-quart), box-shadow 150ms var(--ease-out-quart), color 150ms' }}
            aria-label="Close"
          >
            <Icon name="close" size="w-5 h-5" />
          </button>

          <div ref={bodyRef} className="px-4 py-4 sm:py-6">
            <CardDetailContent
              card={card}
              bestImageUrl={bestImageUrl}
              cardVariants={cardVariants}
              cardPacks={cardPacks}
              showImages={showImages}
              search={search}
            />
          </div>
        </div>

        {/* Phones: every control within thumb reach, none of them over the art */}
        <div className="sm:hidden shrink-0 flex items-center gap-1 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-[#2e303a]">
          <button type="button" className={barButton} onClick={handleClose} aria-label="Close"><Icon name="close" size="w-6 h-6" /></button>
          <DeckStepper card={card} />
          <button type="button" className={barButton} onClick={goPrev} disabled={!hasPrev} aria-label="Previous card"><Icon name="left" size="w-6 h-6" /></button>
          <button type="button" className={barButton} onClick={goNext} disabled={!hasNext} aria-label="Next card"><Icon name="right" size="w-6 h-6" /></button>
        </div>
        </div>
      </>
    )
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-black/50 sm:items-center sm:p-4 overflow-hidden outline-none ${card ? 'items-end' : 'items-center'}`}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={card?.name ?? 'Card'}
      onClick={handleClose}
      style={overlayStyle}
    >
      {inner}
    </div>
  )
}
