import { useState } from 'react'
import { useAppStore } from '../store'
import { changeSavedDeck, countCopies, savedDeck } from '../lib/deck'
import type { Card } from '../types'

const step = 'w-12 shrink-0 text-xl font-bold active:bg-white/20 dark:active:bg-black/10 focus-visible:-outline-offset-2'

/** Adds the card to the open deck: the one on the deck page if that's up, else the saved one. */
export default function DeckStepper({ card }: { card: Card }) {
  const deckPage = useAppStore((state) => state.deckPage)
  const [saved, setSaved] = useState(savedDeck)
  const { name, entries } = deckPage ?? saved
  const count = countCopies(entries, card.id)
  const change = (delta: number) => (deckPage ? deckPage.change(card, delta) : setSaved(changeSavedDeck(card.id, delta)))
  const deck = name ?? 'deck'

  return (
    <div role="group" aria-label={`Copies in ${deck}`} className="flex-1 min-w-0 h-12 flex rounded-xl overflow-hidden bg-slate-900 dark:bg-white text-sm font-semibold text-white dark:text-slate-900 touch-manipulation">
      {count === 0 ? (
        <button type="button" className="flex-1 min-w-0 px-3 truncate active:bg-white/20 dark:active:bg-black/10 focus-visible:-outline-offset-2" onClick={() => change(1)}>
          Add to {deck}
        </button>
      ) : (
        <>
          <button type="button" className={step} onClick={() => change(-1)} aria-label={`Remove one ${card.name}`}>−</button>
          <span role="status" className="flex-1 min-w-0 self-center truncate text-center tabular-nums">{count} in {deck}</span>
          <button type="button" className={step} onClick={() => change(1)} aria-label={`Add one ${card.name}`}>+</button>
        </>
      )}
    </div>
  )
}
