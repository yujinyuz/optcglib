import { useEffect, useState } from 'react'
import { getCardById, getCardPacks, getCardVariants } from '../db'
import type { Card } from '../types'
import { getLanguagePriority } from '../utils'

type CardVariant = { card: Card; images: { language: string; imgUrl: string | null }[]; packs: { title: string; language: string }[] }

/** Card + packs + variants for the detail page and the modal. */
export function useCardData(id: string | undefined, preferredLanguage: 'english' | 'japanese', imageLanguage = preferredLanguage) {
  const [card, setCard] = useState<Card | null>(null)
  const [cardPacks, setCardPacks] = useState<{ packId: string; label: string; rawTitle: string }[]>([])
  const [cardVariants, setCardVariants] = useState<CardVariant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadCard() {
      try {
        if (!id) throw new Error('Missing card ID')
        const result = await getCardById(id, preferredLanguage)
        if (cancelled) return
        setCard(result)

        if (result) {
          const [packs, variantsResult] = await Promise.all([
            getCardPacks(result.id),
            getCardVariants(result.base_id, preferredLanguage),
          ])
          if (cancelled) return
          setCardPacks(packs)
          setCardVariants(variantsResult.variants)
        }
        setError(null)
      } catch (err) {
        if (!cancelled) setError(String(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadCard()
    return () => { cancelled = true }
  }, [id, preferredLanguage])

  // This variant's own art first, else the best art of any variant
  const priority = getLanguagePriority(imageLanguage)
  const best = (images: CardVariant['images']) =>
    images
      .filter((img): img is { language: string; imgUrl: string } => !!img.imgUrl)
      .sort((a, b) => (priority[a.language] ?? 3) - (priority[b.language] ?? 3))[0]?.imgUrl ?? null
  const bestImageUrl = card
    ? best(cardVariants.find((v) => v.card.id === card.id)?.images ?? []) ?? best(cardVariants.flatMap((v) => v.images))
    : null

  return { card, cardPacks, cardVariants, bestImageUrl, loading, error }
}
