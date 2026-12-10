import { getCardVariants } from '../db'
import type { Card } from '../types'
import { getLanguagePriority } from '../utils'

/** The card's next alt art (base -> _p1 -> ... -> base), or null when it has only one. */
export async function getNextArt(card: Card, preferredLanguage: 'english' | 'japanese', imageLanguage = preferredLanguage): Promise<Card | null> {
  const { variants } = await getCardVariants(card.base_id, preferredLanguage)
  if (variants.length < 2) return null
  const i = variants.findIndex((v) => v.card.id.toUpperCase() === card.id.toUpperCase())
  const next = variants[(i + 1) % variants.length]
  const priority = getLanguagePriority(imageLanguage)
  const img = [...next.images].sort((a, b) => (priority[a.language] ?? 3) - (priority[b.language] ?? 3))[0]
  return { ...next.card, img_url: img?.imgUrl ?? null, has_parallel: true }
}
