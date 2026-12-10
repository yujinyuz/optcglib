import { getCardVariants } from '../db'
import type { Card } from '../types'

/** The card's next alt art (base -> _p1 -> ... -> base), or null when it has only one. */
export async function getNextArt(card: Card, preferredLanguage: 'english' | 'japanese'): Promise<Card | null> {
  const { variants } = await getCardVariants(card.base_id, preferredLanguage)
  if (variants.length < 2) return null
  const i = variants.findIndex((v) => v.card.id.toUpperCase() === card.id.toUpperCase())
  const next = variants[(i + 1) % variants.length]
  // images come English-first, the same pick the grid uses
  return { ...next.card, img_url: next.images[0]?.imgUrl ?? null, has_parallel: true }
}
