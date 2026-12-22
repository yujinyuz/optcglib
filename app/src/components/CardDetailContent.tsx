import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '../store'
import { createPortal } from 'react-dom'
import type { Card } from '../types'
import { COLOR_HEX, RARITY_SHORT, RARITY_FULL, CATEGORY_COLORS } from '../types'
import { decodeHtmlEntities, escapeHtml, renderCardText, highlightSearchText, linkCardNames, getAttributeIcon, getAttributeColor, getTextColorForBg, costCircleBg, getExternalImageUrl, groupImagesByLanguage } from '../utils'
import { button, muted, sectionTitle } from '../lib/ui'
import ImageLoader from './ImageLoader'
import PriceLinks from './PriceLinks'
import { Icon, Toast } from './ui'
import { prefersReducedMotion } from '../lib/spring'
import { useBackClose } from '../lib/backClose'

interface CardDetailContentProps {
  card: Card
  bestImageUrl: string | null
  cardVariants: { card: Card; images: { language: string; imgUrl: string | null }[]; packs: { title: string; language: string }[] }[]
  cardPacks: { packId: string; label: string; rawTitle: string }[]
  showImages: boolean
  search: string
  preferredLanguage: string
  variant?: 'page' | 'modal'
}

interface CardImageGalleryProps {
  variants: { card: Card; images: { language: string; imgUrl: string | null }[]; packs: { title: string; language: string }[] }[]
  /** Image shown on top; it gets the ring */
  selectedImgUrl: string | null
  onAltImageClick?: (url: string) => void
}

function CardImageGallery({ variants, selectedImgUrl, onAltImageClick }: CardImageGalleryProps) {
  const { english, japanese } = groupImagesByLanguage(variants)
  const groups: [string, typeof english][] = [['English', english], ['Japanese', japanese]]

  if (onAltImageClick) {
    /* Inline images: clicking one shows it as the main image */
    return (
      <div className="space-y-4">
        {groups.map(([label, images]) =>
          images.length > 0 && (
            <div key={label}>
              <div className={`mb-1.5 text-xs ${muted}`}>{label}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {images.map((img) => (
                  <div key={img.imgUrl} className="flex flex-col items-center gap-1">
                    <ImageLoader
                      src={getExternalImageUrl(img.imgUrl)}
                      alt=""
                      className={`w-full aspect-[5/7] rounded-lg shadow-md cursor-pointer ${img.imgUrl === selectedImgUrl ? 'ring-2 ring-[#2563eb] dark:ring-[#60a5fa]' : ''}`}
                      onClick={() => onAltImageClick(img.imgUrl)}
                    />
                    <a
                      href={img.imgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-slate-600 dark:text-[#94a3b8] hover:text-[#2563eb] dark:hover:text-[#60a5fa] hover:underline"
                    >
                      {img.packName || ''}{img.variantSuffix}
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )
        )}
      </div>
    )
  }

  /* External links */
  return (
    <div className="space-y-3">
      {groups.map(([label, images]) =>
        images.length > 0 && (
          <div key={label}>
            <div className={`mb-1.5 text-xs ${muted}`}>{label}</div>
            <div className="flex flex-wrap gap-1.5">
              {images.filter(img => img.packName).map((img) => (
                <a
                  key={img.imgUrl}
                  href={img.imgUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a] rounded-md px-2.5 py-1 text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white hover:border-[#2563eb] transition-all"
                >
                  {img.packName}{img.variantSuffix}
                  <Icon name="external" size="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  )
}

export default function CardDetailContent({
  card,
  bestImageUrl,
  cardVariants,
  cardPacks,
  showImages,
  search,
  variant = 'page',
}: CardDetailContentProps) {
  // Art picked from the gallery; tied to the card so moving to another card drops it
  const [picked, setPicked] = useState<{ cardId: string; url: string } | null>(null)
  const mainUrl = picked?.cardId === card.id ? picked.url : bestImageUrl
  const mainImageRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  /* A [Name] in the effect text searches card names for it */
  const onCardRefClick = (e: MouseEvent) => {
    const ref = (e.target as HTMLElement).closest('.card-ref')
    if (!ref) return
    const name = ref.textContent!.slice(1, -1)
    if (window.location.pathname !== '/') navigate('/', { replace: variant === 'modal' }) // URL filters only sync on '/'; replace drops the modal's history entry
    const { setFilters, setSelectedCard } = useAppStore.getState()
    setSelectedCard(null)
    setFilters({ search: name, searchScopes: ['name'] })
  }
  const [shareMessage, setShareMessage] = useState('')
  const share = async () => {
    const url = `${window.location.origin}/c/${card.id}`
    // Phones get the share sheet; with a mouse, copying is quicker
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) return navigator.share({ url }).catch(() => {}) // dismissed
    setShareMessage(await navigator.clipboard.writeText(url).then(() => 'Card link copied', () => "Couldn't copy the link"))
    setTimeout(() => setShareMessage(''), 2500)
  }

  const [zoomed, setZoomed] = useState<string | null>(null)
  useBackClose(zoomed !== null, () => setZoomed(null))

  const pick = (url: string) => {
    // Each art is its own card id; open it, so the address and the deck button follow the art shown
    const art = cardVariants.find((v) => v.images.some((img) => img.imgUrl === url))!.card
    setPicked({ cardId: art.id, url })
    if (art.id !== card.id) {
      if (variant === 'modal') useAppStore.getState().setSelectedCard(art)
      else navigate(`/c/${art.id}`, { replace: true })
    }
    // The gallery sits below; bring the main image into view (works in the modal and on the page)
    mainImageRef.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  // Escape closes the zoom only; capture on window runs before the modal's own Escape (close) handler
  useEffect(() => {
    if (!zoomed) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setZoomed(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [zoomed])

  const isModal = variant === 'modal'
  const hasCounter = (!showImages || !mainUrl) && card.counter !== null
  const px = isModal ? (hasCounter ? 'pl-6 pr-3 sm:pl-7 sm:pr-4' : 'px-3 sm:px-4') : (hasCounter ? 'pl-6 pr-4' : 'px-4')
  const p = isModal ? 'p-3 sm:p-4' : 'p-4'

  const primaryColor = card.colors[0] ? COLOR_HEX[card.colors[0]] : '#64748b'
  const costBg = costCircleBg(card)
  const categoryColor = CATEGORY_COLORS[card.category]

  const variantSuffix = card.id !== card.base_id
    ? (card.id.match(/_p\d+$/) ? ' (Parallel)'
    : card.id.match(/_r\d+$/) ? ' (Reprint)'
    : '')
    : ''

  return (
    <>
      {/* Card profile */}
      <div className={`relative overflow-hidden rounded-xl bg-white dark:bg-[#1a1d2e] ${isModal ? '' : 'shadow-md shadow-black/5'}`}>
        {/* Vertical counter strip — left edge */}
        {(!showImages || !mainUrl) && card.counter !== null && (
          <div className="absolute left-0 top-1/2 -translate-y-1/2 z-10 flex items-center justify-center bg-slate-900 dark:bg-black w-4 py-3 rounded-r shadow-md">
            <span
              className="text-[10px] font-bold text-white tracking-wider leading-tight"
              style={{ writingMode: 'vertical-lr', textOrientation: 'mixed', transform: 'rotate(180deg)' }}
            >
              ⚡&nbsp;+{card.counter}
            </span>
          </div>
        )}

        {/* Top strip: Cost | Power | Attribute */}
        {(!showImages || !mainUrl) && (
          <div
            className={`flex items-center justify-between ${px} pt-4 pb-2`}
            style={{ background: card.colors.length > 1 ? `linear-gradient(to right, ${card.colors.map(c => COLOR_HEX[c] || '#64748b').map(h => `${h}18`).join(', ')})` : `${primaryColor}18` }}
          >
            {card.cost !== null ? (
              <span
                className={`inline-flex items-center justify-center w-10 h-10 rounded-full text-lg font-bold shadow-md ${getTextColorForBg(primaryColor)}`}
                style={costBg}
              >
                {card.cost}
              </span>
            ) : (
              <span className="w-10" />
            )}

            <div className="flex items-center gap-2">
              {card.power !== null && (
                <span className="text-2xl font-bold text-slate-900 dark:text-white leading-none">
                  {card.power}
                </span>
              )}
              {card.attributes.length > 0 && (
                <div className={`inline-flex items-center ${card.attributes.length > 1 ? 'divide-x divide-white/20' : ''}`}>
                  {card.attributes.map((attr, i) => (
                    <span
                      key={attr}
                      className={`inline-flex items-center justify-center w-8 h-8 text-sm font-bold ${getTextColorForBg(getAttributeColor(attr))} ${card.attributes.length === 1 ? 'rounded-full' : i === 0 ? 'rounded-l-full' : 'rounded-r-full'}`}
                      style={{ backgroundColor: getAttributeColor(attr) }}
                    >
                      {getAttributeIcon(attr)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Card image */}
        {showImages && mainUrl ? (
          <div ref={mainImageRef} className="flex items-center justify-center py-2">
            <div className="relative w-full max-w-xs aspect-[5/7] rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1a1d2e] shadow-md">
              <div className="absolute inset-0 flex items-center justify-center">
                <img
                  src="/loading-logo.webp"
                  alt=""
                  className="w-20 opacity-30 animate-pulse dark:invert"
                />
              </div>
              <ImageLoader
                key={mainUrl}
                src={getExternalImageUrl(mainUrl)}
                alt={card.name}
                className="absolute inset-0 w-full h-full object-contain cursor-zoom-in"
                onClick={() => setZoomed(getExternalImageUrl(mainUrl))}
              />
            </div>
          </div>
        ) : mainUrl && (
          <div className="flex items-center justify-center py-4">
            <a
              href={mainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center w-14 h-14 rounded-full bg-white dark:bg-[#1a1d2e] text-slate-600 dark:text-[#94a3b8] hover:text-[#3b82f6] shadow-md hover:scale-110 transition-all"
              title="Open card image in new tab"
            >
              <Icon name="external" size="w-7 h-7" />
            </a>
          </div>
        )}

        {/* Card Effect */}
        {(card.effect || card.trigger_text) && (
          <div className={`${px} pb-3`}>
            <div className={`mt-3 rounded-lg bg-slate-50 dark:bg-[#0f1117] ${p}`} onClick={onCardRefClick}>
              {card.effect && (
                <div
                  className="text-sm text-slate-900 dark:text-white leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: highlightSearchText(linkCardNames(renderCardText(card.effect)), search) }}
                />
              )}
              {card.trigger_text && (
                <div
                  className={`text-sm text-slate-700 dark:text-[#94a3b8] leading-relaxed ${card.effect ? 'mt-2' : ''}`}
                  dangerouslySetInnerHTML={{ __html: highlightSearchText(linkCardNames(renderCardText(card.trigger_text)), search) }}
                />
              )}
            </div>
          </div>
        )}

        {/* Category -> Name -> Type */}
        <div className={`${px} pb-3`}>
          <div
            className="text-[10px] font-medium tracking-[0.3em] uppercase text-center"
            style={card.rarity === 'Leader' ? { color: '#f59e0b' } : (categoryColor ? { color: categoryColor } : undefined)}
          >
            {card.rarity === 'Leader' && (
              <svg className="w-3 h-3 inline-block mr-0.5 -mt-0.5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm2-2h10v2H7v-2z" />
              </svg>
            )}
            {card.category === 'Don' ? 'DON!!' : card.category}
          </div>

          <h1 className="mt-0.5 text-2xl text-slate-900 dark:text-white text-center leading-snug card-name">
            <span dangerouslySetInnerHTML={{ __html: highlightSearchText(escapeHtml(decodeHtmlEntities(card.name)), search) }} />
            {variantSuffix && <span className="text-sm font-normal text-slate-600 dark:text-[#94a3b8]">{variantSuffix}</span>}
          </h1>

          {card.types.length > 0 && (
            <div className="mt-0.5 text-sm text-center text-slate-600 dark:text-[#94a3b8]">
              <span dangerouslySetInnerHTML={{ __html: highlightSearchText(escapeHtml(card.types.join(' / ')), search) }} />
            </div>
          )}

          {/* Attributes — text labels below types (no-image mode) */}
          {(!showImages || !mainUrl) && card.attributes.length > 0 && (
            <div className="mt-0.5 text-sm text-center truncate">
              {card.attributes.map((attr, i) => (
                <span key={attr} style={{ color: getAttributeColor(attr) }}>
                  {attr}{i < card.attributes.length - 1 && <span className="text-slate-600 dark:text-[#94a3b8]"> / </span>}
                </span>
              ))}
            </div>
          )}

        </div>

        {/* Bottom banner */}
        <div className={`${px} py-3 bg-slate-900 dark:bg-[#0c0e17] text-white`}>
          <div className="flex items-center justify-between text-sm">
            <span className="font-mono">{card.base_id}</span>
            <div className="flex items-center gap-2">
              {card.rarity === 'Leader' ? (
                <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-500 text-white" title="Leader">
                  L
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-white/20" title={RARITY_FULL[RARITY_SHORT[card.rarity]] || card.rarity}>
                  {RARITY_SHORT[card.rarity] || card.rarity}
                </span>
              )}
              {(
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20 text-xs font-bold" title={`Block ${card.block_number ?? 'X'}`}>
                  {card.block_number ?? 'X'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <button type="button" className={`${button} w-full mt-3`} onClick={share}><Icon name="share" />Share card</button>
      {shareMessage && <Toast>{shareMessage}</Toast>}

      {/* Price links */}
      <PriceLinks baseId={card.base_id} />

      {/* Image variants / card images */}
      {cardVariants.length > 0 && (
        <div className="mt-6">
          <h2 className={`${sectionTitle} mb-2`}>
            Card images
          </h2>
          <CardImageGallery variants={cardVariants} selectedImgUrl={mainUrl} {...(showImages ? { onAltImageClick: pick } : {})} />
        </div>
      )}

      {/* Packs */}
      {cardPacks.length > 0 && (
        <div className="mt-6">
          <h2 className={`${sectionTitle} mb-2`}>
            Found in
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {cardPacks.map((pack) => (
              <span
                key={pack.packId}
                className="text-xs bg-slate-100 dark:bg-[#25283a] rounded-md px-2 py-1 text-slate-600 dark:text-[#94a3b8]"
                title={pack.label}
              >
                {pack.rawTitle}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Full-screen zoom of the main image. Portal: inside the modal, its transform would trap a fixed overlay */}
      {zoomed && createPortal(
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center cursor-zoom-out"
          onClick={(e) => { e.stopPropagation(); setZoomed(null) }}
        >
          <ImageLoader src={zoomed} alt="Full view" className="max-w-[90vw] max-h-[90dvh] object-contain" />
        </div>,
        document.body,
      )}
    </>
  )
}
