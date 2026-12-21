import { useEffect, useState } from 'react'

export interface PriceEntry { cid: string; rarity: string; name: string; h: [string, number][] }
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

// Promo-page parallels keep the plain rarity (UC) and only say パラレル in the name
export const isParallel = (e: PriceEntry) => e.rarity.startsWith('P-') || e.name.includes('パラレル')

/**
 * Cheapest current Yuyu-tei price for a card id. Alt-art ids (OP01-120_P1) use the
 * parallel ("P-…") printings; base ids use the regular ones. Falls back to any printing.
 */
export function cheapestPrice(data: PriceData | null, id: string): number | undefined {
  const [baseId, variant] = id.toUpperCase().split('_')
  const entries = data?.cards[baseId] ?? []
  const matching = entries.filter((e) => isParallel(e) === Boolean(variant))
  // shortcut: picks the cheapest parallel, can't tell _P1 from _P2; map by Yuyu-tei name if that matters
  const latest = (matching.length ? matching : entries).map((e) => e.h[e.h.length - 1][1])
  return latest.length ? Math.min(...latest) : undefined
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
