import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCardById } from '../db'
import { isParallel, pct, priceChanges, usePrices, yen, type PriceChange } from '../lib/prices'
import { useAppStore } from '../store'
import type { Card } from '../types'
import { getExternalImageUrl } from '../utils'
import { Change } from './PriceLinks'

export default function PricesPage() {
  const navigate = useNavigate()
  const data = usePrices()
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const showImages = useAppStore((s) => s.loadExternalImages && (!s.isSlowConnection || s.slowConnectionOverride))
  const [picked, setPicked] = useState('')

  const byDate = useMemo(() => (data ? priceChanges(data) : new Map<string, never>()), [data])
  const dates = [...byDate.keys()]
  const date = picked || dates[0]
  const changes = byDate.get(date) ?? []
  const up = changes.filter((c) => c.to > c.from).length

  // Card for each printing: English name and art from the card DB
  const [cards, setCards] = useState<Record<string, Card | null>>({})
  useEffect(() => {
    let cancelled = false
    // shortcut: parallels all use the _p1 art, can't tell _p1 from _p2; map by Yuyu-tei name if that matters
    const load = async ({ baseId, entry }: PriceChange) =>
      (isParallel(entry) && await getCardById(`${baseId}_p1`, undefined, imageLanguage)) || getCardById(baseId, undefined, imageLanguage)
    Promise.all((byDate.get(date) ?? []).map(async (c) => [c.entry.cid, await load(c)] as const))
      .then((pairs) => { if (!cancelled) setCards(Object.fromEntries(pairs)) })
      .catch(() => {}) // the Japanese names still show
    return () => { cancelled = true }
  }, [byDate, date, imageLanguage])

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Price changes</h1>
        {dates.length > 0 && (
          <>
            <select
              value={date}
              onChange={(e) => setPicked(e.target.value)}
              aria-label="Scrape date"
              className="text-base sm:text-sm rounded-lg px-3 py-1.5 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]"
            >
              {dates.map((d) => <option key={d}>{d}</option>)}
            </select>
            <span className="text-sm text-slate-600 dark:text-[#94a3b8]">
              {changes.length} changes · {up} up · {changes.length - up} down
            </span>
          </>
        )}
      </div>

      {dates.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-[#94a3b8]">{data ? 'No price changes recorded yet.' : 'Prices are unavailable.'}</p>
      ) : (
        <ul className="rounded-lg border border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e] divide-y divide-slate-100 dark:divide-[#25283a]">
          {changes.map(({ baseId, entry, from, to }, i) => {
            const card = cards[entry.cid]
            return (
            <li key={`${entry.cid}-${i}`}>
              <button
                type="button"
                onClick={() => (card ? setSelectedCard(card) : navigate(`/c/${baseId}`))}
                title={entry.name}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-[#25283a]"
              >
                {showImages && (
                  <span className="w-10 aspect-[5/7] rounded shrink-0 overflow-hidden bg-slate-100 dark:bg-[#25283a]">
                    {card?.img_url && <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-full h-full object-cover" />}
                  </span>
                )}
                <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-2">
                  <span className="block shrink-0 font-mono text-xs text-slate-500 dark:text-[#94a3b8]">{baseId} {entry.rarity}</span>
                  {card && <span className="block truncate text-slate-900 dark:text-white">{card.name}</span>}
                  <span className="block truncate text-xs text-slate-500 dark:text-[#94a3b8]">{entry.name}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-slate-500 dark:text-[#94a3b8]">
                  {yen.format(from)} → <span className="block sm:inline font-semibold text-slate-900 dark:text-white">{yen.format(to)}</span>
                </span>
                <span className="shrink-0 w-14 text-right"><Change value={pct(to, from)} /></span>
              </button>
            </li>
            )
          })}
        </ul>
      )}
      {data && <p className="text-xs text-slate-500 dark:text-[#94a3b8]">Yuyu-Tei prices as of {data.updated}</p>}
    </div>
  )
}
