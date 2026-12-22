import { useParams, Link } from 'react-router-dom'
import { useAppStore } from '../store'
import { useCardData } from '../lib/useCardData'
import { button, page } from '../lib/ui'
import CardDetailContent from './CardDetailContent'
import { EmptyState, Icon, Loading } from './ui'

export default function CardDetail() {
  const { id } = useParams<{ id: string }>()
  const search = useAppStore((state) => state.filters.search)
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const loadExternalImages = useAppStore((state) => state.loadExternalImages)
  const isSlowConnection = useAppStore((state) => state.isSlowConnection)
  const slowConnectionOverride = useAppStore((state) => state.slowConnectionOverride)
  const showImages = loadExternalImages && (!isSlowConnection || slowConnectionOverride)

  const { card, cardPacks, cardVariants, bestImageUrl, loading, error } = useCardData(id, preferredLanguage, imageLanguage)

  if (loading) return <Loading label="Loading card…" />

  if (error || !card) {
    return <EmptyState action={<Link to="/" className={button}>Back to cards</Link>}>{error || 'Card not found.'}</EmptyState>
  }

  return (
    <div className={`${page} max-w-lg mx-auto`}>
      {/* Back link */}
      <Link to="/" className={`${button} mb-4`}><Icon name="left" />Back to cards</Link>

      <CardDetailContent
        card={card}
        bestImageUrl={bestImageUrl}
        cardVariants={cardVariants}
        cardPacks={cardPacks}
        showImages={showImages}
        search={search}
        preferredLanguage={preferredLanguage}
        variant="page"
      />
    </div>
  )
}
