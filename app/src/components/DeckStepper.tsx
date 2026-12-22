import { useState } from 'react'
import { useAppStore } from '../store'
import { changeSavedDeck, countCopies, savedDeck } from '../lib/deck'
import { primaryButton } from '../lib/ui'
import type { Card } from '../types'
import { Stepper } from './ui'

/** Adds the card to the open deck: the one on the deck page if that's up, else the saved one. */
export default function DeckStepper({ card }: { card: Card }) {
  const deckPage = useAppStore((state) => state.deckPage)
  const [saved, setSaved] = useState(savedDeck)
  const { name, entries } = deckPage ?? saved
  const count = countCopies(entries, card.id)
  const change = (delta: number) => (deckPage ? deckPage.change(card, delta) : setSaved(changeSavedDeck(card.id, delta)))
  const deck = name ?? 'deck'

  return count === 0 ? (
    <button type="button" className={`${primaryButton} flex-1 min-w-0`} onClick={() => change(1)}>
      <span className="truncate">Add to {deck}</span>
    </button>
  ) : (
    <Stepper name={card.name} onChange={change} className="flex-1 min-w-0"><span role="status">{count} in {deck}</span></Stepper>
  )
}
