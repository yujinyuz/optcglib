import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCardById } from '../db'
import { pct, priceChanges, usePrices, yen } from '../lib/prices'
import { useAppStore } from '../store'
import { Change } from './PriceLinks'

export default function PricesPage() {
  const navigate = useNavigate()
  const data = usePrices()
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const [picked, setPicked] = useState('')

  const byDate = useMemo(() => (data ? priceChanges(data) : new Map<string, never>()), [data])
  const dates = [...byDate.keys()]
  const date = picked || dates[0]
  const changes = byDate.get(date) ?? []
  const up = changes.filter((c) => c.to > c.from).length

  // Yuyu-Tei names are Japanese; the card DB has the English ones
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => {
    let cancelled = false
    const ids = [...new Set((byDate.get(date) ?? []).map((c) => c.baseId))]
    Promise.all(ids.map((id) => getCardById(id).then((c) => [id, c?.name ?? ''] as const)))
      .then((pairs) => { if (!cancelled) setNames(Object.fromEntries(pairs)) })
      .catch(() => {}) // the Japanese names still show
    return () => { cancelled = true }
  }, [byDate, date])

  async function openCard(id: string) {
    const card = await getCardById(id, preferredLanguage).catch(() => null)
    if (card) setSelectedCard(card)
    else navigate(`/c/${id}`) // shows "Card not found"
  }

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
          {changes.map(({ baseId, entry, from, to }, i) => (
            <li key={`${entry.cid}-${i}`}>
              <button
                type="button"
                onClick={() => openCard(baseId)}
                title={entry.name}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-[#25283a]"
              >
                <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-2">
                  <span className="block shrink-0 font-mono text-xs text-slate-500 dark:text-[#94a3b8]">{baseId} {entry.rarity}</span>
                  {names[baseId] && <span className="block truncate text-slate-900 dark:text-white">{names[baseId]}</span>}
                  <span className="block truncate text-xs text-slate-500 dark:text-[#94a3b8]">{entry.name}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-slate-500 dark:text-[#94a3b8]">
                  {yen.format(from)} → <span className="block sm:inline font-semibold text-slate-900 dark:text-white">{yen.format(to)}</span>
                </span>
                <span className="shrink-0 w-14 text-right"><Change value={pct(to, from)} /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && <p className="text-xs text-slate-500 dark:text-[#94a3b8]">Yuyu-Tei prices as of {data.updated}</p>}
    </div>
  )
}
