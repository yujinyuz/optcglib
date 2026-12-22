import { useEffect, useState } from 'react'

export interface PriceEntry { cid: string; rarity: string; name: string; name_en?: string; h: [string, number][] }
export interface PriceData { updated: string; cards: Record<string, PriceEntry[]> }

// Fetched once and shared by every view; failures just hide prices
const pricesPromise: Promise<PriceData | null> = fetch('/prices.json')
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null)

export function usePrices() {
  const [data, setData] = useState<PriceData | null>(null)
  useEffect(() => { pricesPromise.then(setData) }, [])
  return data
}

export const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' })

/** Currencies yen can be converted to, with the locale that formats each one. */
export const CURRENCIES = { PHP: 'en-PH', HKD: 'en-HK', MYR: 'ms-MY', IDR: 'id-ID', SGD: 'en-SG' }
export type Currency = keyof typeof CURRENCIES | 'JPY'

/** The typed yen multiplier, or undefined unless it's a positive number. */
export function parseRate(text: string) {
  const rate = Number(text)
  return rate > 0 && Number.isFinite(rate) ? rate : undefined
}

/** Yen times the rate, to 2 decimals or to the nearest whole unit. */
export function convert(amount: number, rate: number, round: boolean) {
  const unit = round ? 1 : 100
  return Math.round(+(amount * rate * unit).toFixed(6)) / unit // toFixed: 50 * 0.29 is 14.499999999999998
}

export function formatMoney(amount: number, currency: Currency) {
  if (currency === 'JPY') return yen.format(amount)
  // IDR defaults to 0 decimals, which would hide what "round off" does
  return new Intl.NumberFormat(CURRENCIES[currency], { style: 'currency', currency, minimumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' }).format(amount)
}

// Promo-page parallels keep the plain rarity (UC) and only say パラレル in the name
const isParallel = (e: PriceEntry) => e.rarity.startsWith('P-') || e.name.includes('パラレル')

/** The parts of a getCardVariants() row needed to match an art to a listing. */
export interface ArtVariant { card: { id: string; rarity: string }; packs: { title: string }[] }

export const latestPrice = (e: PriceEntry) => e.h[e.h.length - 1][1]

const cheapest = (entries: PriceEntry[]): PriceEntry | undefined =>
  entries.reduce<PriceEntry | undefined>((min, e) => (min && latestPrice(min) <= latestPrice(e) ? min : e), undefined)

/** The highest-priced listing of a card, any art. */
export const priciest = (data: PriceData | null, baseId: string): PriceEntry | undefined =>
  data?.cards[baseId]?.reduce((max, e) => (latestPrice(e) > latestPrice(max) ? e : max))

const byNumber = new Intl.Collator('en', { numeric: true }).compare
const isAlt = (id: string) => /_P/i.test(id) // _R ids are reprints of the regular art
/** Listing prefixes for the art's packs: "... [EB-01]" -> eb01. Empty for promos. */
const setsOf = (v: ArtVariant) =>
  v.packs.flatMap((p) => [...p.title.matchAll(/(OP|EB|ST|PRB)-?(\d\d)/g)].map((m) => (m[1] + m[2]).toLowerCase()))
const inSetsOf = (v: ArtVariant, e: PriceEntry) => {
  const sets = setsOf(v)
  return sets.length ? sets.includes(e.cid.split('/')[0]) : e.cid.startsWith('promo-')
}

/**
 * Yuyu-tei listing for a card art: the picked one (`cid`), else a best guess, since nothing links
 * the two. Guesses by SP rarity, then the art's set, then parallel or not; arts sharing a set are
 * matched in order (_P1 = first parallel listed). Without `variants` it's the cheapest of the same kind.
 */
export function printingFor(data: PriceData | null, id: string, variants: ArtVariant[] = [], cid?: string): PriceEntry | undefined {
  const artId = id.toUpperCase()
  const all = data?.cards[artId.split('_')[0]] ?? []
  const picked = cid && all.find((e) => e.cid === cid)
  if (picked) return picked

  const sameKind = (entries: PriceEntry[]) => {
    const kind = entries.filter((e) => isParallel(e) === isAlt(artId))
    return kind.length ? kind : entries
  }
  const art = variants.find((v) => v.card.id.toUpperCase() === artId)
  if (!art) return cheapest(sameKind(all))

  const isSP = art.card.rarity === 'Special'
  const sameSP = all.filter((e) => (e.rarity === 'SP') === isSP)
  const pool = sameSP.length ? sameSP : all
  const sets = setsOf(art)
  const inSet = sameKind(pool.filter((e) => inSetsOf(art, e)))
  if (!sets.length || !inSet.length) return cheapest(inSet.length ? inSet : sameKind(pool))

  const siblings = variants
    .filter((v) => isAlt(v.card.id) === isAlt(artId) && (v.card.rarity === 'Special') === isSP && setsOf(v).some((s) => sets.includes(s)))
    .map((v) => v.card.id.toUpperCase())
    .sort(byNumber)
  inSet.sort((a, b) => byNumber(a.cid, b.cid))
  return inSet[Math.min(siblings.indexOf(artId), inSet.length - 1)]
}

/** Reverse of printingFor: the art id that best fits a listing. Same set and SP rarity first, then the art whose guess is this listing. */
export function artFor(data: PriceData | null, entry: PriceEntry, variants: ArtVariant[]): string | undefined {
  const score = (v: ArtVariant) => {
    const sameSP = (v.card.rarity === 'Special') === (entry.rarity === 'SP')
    return (sameSP && inSetsOf(v, entry) ? 8 : 0)
      + (printingFor(data, v.card.id, variants)?.cid === entry.cid ? 4 : 0)
      + (sameSP ? 2 : 0)
      + (isAlt(v.card.id) === isParallel(entry) ? 1 : 0)
  }
  return variants.map((v) => ({ id: v.card.id, score: score(v) })).sort((a, b) => b.score - a.score || byNumber(a.id, b.id))[0]?.id
}

/** Percent change, 0 when there is no earlier price. */
export function pct(now: number, before?: number) {
  return before ? Math.round(((now - before) / before) * 100) : 0
}

export interface PriceChange { baseId: string; entry: PriceEntry; from: number; to: number }

/** Every price change by scrape date, newest date first, biggest yen move first. A printing's first price is not a change. */
export function priceChanges(data: PriceData): Map<string, PriceChange[]> {
  const byDate = new Map<string, PriceChange[]>()
  for (const [baseId, entries] of Object.entries(data.cards)) {
    for (const entry of entries) {
      entry.h.slice(1).forEach(([date, to], i) => {
        const change = { baseId, entry, from: entry.h[i][1], to }
        const list = byDate.get(date)
        if (list) list.push(change)
        else byDate.set(date, [change])
      })
    }
  }
  for (const list of byDate.values()) list.sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
  return new Map([...byDate].sort(([a], [b]) => b.localeCompare(a)))
}
