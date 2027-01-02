import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCardById, getCardVariants, queryCards } from '../db'
import { artFor, changesSinceStart, latestPrice, pct, PRICE_RANGES, PRICE_SORTS, priceChanges, pricesPromise, searchPrices, splitPriceSearch, type PriceData, type PriceMove, type PriceRange, type PriceSort } from '../lib/prices'
import { searchHint } from '../lib/searchHint'
import { useCurrency } from '../lib/useCurrency'
import { button, field, muted, page, sectionTitle, surface } from '../lib/ui'
import { useAppStore } from '../store'
import type { Card } from '../types'
import { getExternalImageUrl } from '../utils'
import CurrencyPicker from './CurrencyPicker'
import { Change } from './PriceLinks'
import { EmptyState, Icon, SearchField, Segmented } from './ui'

const WATCH_KEY = 'optcg-watchlist' // listing ids (cid)
const WATCH_CLOSED_KEY = 'optcg-watchlist-closed'
const loadWatched = (): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(WATCH_KEY) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

const PAGE = 50 // results per "Show more"
const list = `rounded-lg ${surface} divide-y divide-slate-100 dark:divide-[#25283a] overflow-hidden`

/** "Dec 22", with the year only when it isn't `year`. */
const day = (date: string, year = '') =>
  new Date(`${date}T00:00`).toLocaleDateString('en', { month: 'short', day: 'numeric', year: date.startsWith(year || '-') ? undefined : 'numeric' })

/** When a listing's price last changed, '' if it never has. */
const lastChange = (m: PriceMove) => (m.entry.h.length > 1 ? m.entry.h.at(-1)![0] : '')

function PriceRow({ data, baseId, entry, from, to, show, note, watched, onWatch }: PriceMove & {
  data: PriceData
  show: (yen: number) => string
  note?: string
  watched: boolean
  onWatch: () => void
}) {
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const setSelectedCard = useAppStore((state) => state.setSelectedCard)
  const showImages = useAppStore((s) => s.loadExternalImages && (!s.isSlowConnection || s.slowConnectionOverride))

  // The card art that matches this listing
  const [card, setCard] = useState<Card | null>(null)
  useEffect(() => {
    let cancelled = false
    getCardVariants(baseId)
      .then(({ variants }) => getCardById(artFor(data, entry, variants) ?? baseId, undefined, imageLanguage))
      .then((found) => { if (!cancelled) setCard(found) })
      .catch(() => {}) // the name still shows
    return () => { cancelled = true }
  }, [data, baseId, entry, imageLanguage])

  return (
    <li className="flex hover:bg-slate-50 dark:hover:bg-[#25283a]/50">
      <button
        type="button"
        onClick={() => setSelectedCard(card ?? { id: baseId })}
        title={entry.name}
        className="flex-1 min-w-0 flex items-center gap-3 pl-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3b82f6]"
      >
        {showImages && (
          <span className="w-12 aspect-[5/7] rounded shrink-0 overflow-hidden bg-slate-100 dark:bg-[#25283a]">
            {card?.img_url && <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-full h-full object-cover" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold leading-snug text-slate-900 dark:text-white">{entry.name_en ?? entry.name}</span>
          <span className={`mt-0.5 block font-mono text-xs ${muted}`}>{baseId} · {entry.rarity}</span>
          {note && <span className={`block text-xs ${muted}`}>{note}</span>}
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-base font-bold text-slate-900 dark:text-white">{show(to)}</span>
          {from !== undefined && (
            <span className={`flex items-baseline justify-end gap-x-1.5 text-xs max-sm:flex-col max-sm:items-end ${muted}`}>
              <Change value={pct(to, from)} />
              <span>was {show(from)}</span>
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        aria-pressed={watched}
        aria-label={`Watch ${entry.name_en ?? entry.name}, ${baseId} ${entry.rarity}`}
        title={watched ? 'Stop watching' : 'Watch'}
        onClick={onWatch}
        className={`w-11 shrink-0 flex items-center justify-center transition active:scale-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3b82f6] ${watched ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white'}`}
      >
        <svg className="w-5 h-5" fill={watched ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
          <path strokeLinejoin="round" d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
        </svg>
      </button>
    </li>
  )
}

function Prices() {
  const data = use(pricesPromise)
  const [params, setParams] = useSearchParams()
  const query = params.get('find') ?? '' // not `q`: the store loads that into the card grid's search
  const inputRef = useRef<HTMLInputElement>(null)

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const search = (text: string) => {
    setParam('find', text)
    window.scrollTo(0, 0)
  }

  // The input is uncontrolled because the router updates the URL late, which would make typing jump.
  // This follows changes from outside it, such as the Prices nav button.
  useEffect(() => {
    const input = inputRef.current
    if (input && input !== document.activeElement) input.value = query
  }, [query])

  const currency = useCurrency()
  const [watched, setWatched] = useState(loadWatched)
  const toggleWatch = (cid: string) => {
    const saved = loadWatched() // re-read: another tab may have changed it
    const next = saved.includes(cid) ? saved.filter((c) => c !== cid) : [...saved, cid]
    setWatched(next)
    localStorage.setItem(WATCH_KEY, JSON.stringify(next))
  }
  const [watchClosed, setWatchClosed] = useState(() => localStorage.getItem(WATCH_CLOSED_KEY) === '1')

  const start = useMemo(() => data && changesSinceStart(data), [data])
  const byDate = useMemo(() => (data ? priceChanges(data) : new Map<string, never>()), [data])

  // Cards come from the same search as the home page. `query`: what `ids` answers, which lags the box.
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const [found, setFound] = useState<{ query: string; ids: Set<string> | null } | null>(null)
  useEffect(() => {
    if (!data) return
    let cancelled = false
    const timer = setTimeout(async () => {
      if (!query.trim()) return setFound(null)
      const { cards } = splitPriceSearch(data, query)
      const ids = cards
        ? await queryCards({ search: cards, hideVariants: true, limit: 10000, preferredLanguage })
          .then((r) => new Set(r.cards.map((c) => c.id)), () => new Set<string>()) // on failure listing text still matches
        : null
      if (!cancelled) setFound({ query, ids })
    }, query.trim() ? 200 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [data, query, preferredLanguage])
  const results = useMemo(
    () => data && found && searchPrices(data, found.query, found.ids).map((r): PriceMove => ({ ...r, from: r.entry.h.at(-2)?.[1], to: latestPrice(r.entry) })),
    [data, found],
  )
  const [more, setMore] = useState({ list: '', count: PAGE }) // `list`: the results it was pressed on; others start over

  if (!data || !start) return (
    <EmptyState action={<button type="button" className={button} onClick={() => window.location.reload()}>Reload</button>}>Prices couldn’t be loaded. Check your connection.</EmptyState>
  )

  const dates = [...byDate.keys()]
  const date = [...dates, 'start'].find((d) => d === params.get('date')) ?? dates[0]
  const show = (['up', 'down'] as const).find((s) => s === params.get('show')) ?? 'all'
  const searching = !!query.trim()
  const defaultSort: PriceSort = searching ? 'high' : 'yen'
  const sort = (Object.keys(PRICE_SORTS) as PriceSort[]).find((s) => s === params.get('sort')) ?? defaultSort
  const range = (Object.keys(PRICE_RANGES) as PriceRange[]).find((r) => r === params.get('price'))
  // Converted, 999 would read ₱399.6, so those labels end where the next range starts
  const rangeLabel = ({ min, max }: { min: number; max: number }) =>
    min === 0 ? `Under ${currency.show(max + 1)}`
      : max === Infinity ? `${currency.show(min)} and up`
        : `${currency.show(min)} to ${currency.show(currency.rate ? max + 1 : max)}`
  const arrange = (moves: PriceMove[]) => moves
    .filter((m) => !range || (m.to >= PRICE_RANGES[range].min && m.to <= PRICE_RANGES[range].max))
    .sort(PRICE_SORTS[sort].compare)

  const changes = arrange(date === 'start' ? start.moves : byDate.get(date) ?? [])
  const byDirection = {
    all: changes,
    up: changes.filter((c) => c.to > c.from!),
    down: changes.filter((c) => c.to < c.from!),
  }

  const listings = searching && results ? arrange(results) : null
  const listKey = `${found?.query}|${sort}|${range}`
  const count = more.list === listKey ? more.count : PAGE

  // Each watched listing with its last change, most recent change first
  const watching = Object.entries(data.cards)
    .flatMap(([baseId, entries]) => entries.filter((e) => watched.includes(e.cid)).map((entry) => ({ baseId, entry, from: entry.h.at(-2)?.[1], to: latestPrice(entry) })))
    .sort((a, b) => lastChange(b).localeCompare(lastChange(a)) || PRICE_SORTS.yen.compare(a, b))

  const year = data.updated.slice(0, 4)
  const row = (m: PriceMove, note?: string) => (
    <PriceRow key={m.entry.cid} data={data} {...m} show={currency.show} note={note} watched={watched.includes(m.entry.cid)} onWatch={() => toggleWatch(m.entry.cid)} />
  )
  // Outside the changes list nothing else says when the change was
  const datedRow = (m: PriceMove) => row(m, lastChange(m) && `Changed ${day(lastChange(m), year)}`)

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">Prices</h1>
        <p className={`text-xs ${muted}`}>Yuyu-Tei, {day(data.updated)}</p>
        <CurrencyPicker {...currency} className="ml-auto" />
      </div>

      <div className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 -my-2 py-2 bg-slate-50 dark:bg-[#0f1117]">
        <SearchField
          ref={inputRef}
          defaultValue={query}
          onChange={(e) => search(e.target.value)}
          placeholder={`${searchHint}, or nami sp`}
          aria-label="Search prices"
          busy={searching && found?.query !== query}
          onClear={query ? () => { inputRef.current!.value = ''; search('') } : undefined}
        />
      </div>

      {!searching && watching.length > 0 && (
        <details
          open={!watchClosed}
          onToggle={(e) => {
            const closed = !e.currentTarget.open
            setWatchClosed(closed)
            localStorage.setItem(WATCH_CLOSED_KEY, closed ? '1' : '0')
          }}
          className="group"
        >
          <summary className={`flex items-center gap-1.5 min-h-11 sm:min-h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden ${sectionTitle}`}>
            Watching <span className={`font-normal tabular-nums ${muted}`}>{watching.length}</span>
            <Icon name="down" className={`transition-transform group-open:rotate-180 ${muted}`} />
          </summary>
          <ul className={list}>{watching.map(datedRow)}</ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!searching && dates.length > 0 && (
          <div className="flex w-full sm:w-auto gap-2">
            <Segmented
              label="Show"
              value={show}
              options={(['all', 'up', 'down'] as const).map((s) => ({ value: s, label: <><span className="capitalize">{s}</span> <span className="tabular-nums font-normal">{byDirection[s].length}</span></> }))}
              onChange={(s) => setParam('show', s === 'all' ? '' : s)}
              className="flex-1"
            />
            <select value={date} onChange={(e) => setParam('date', e.target.value === dates[0] ? '' : e.target.value)} aria-label="Changes on" className={`${field} min-w-0`}>
              {dates.map((d) => <option key={d} value={d}>{day(d, year)}</option>)}
              <option value="start">Since {day(start.since, year)}</option>
            </select>
          </div>
        )}
        <select value={range ?? ''} onChange={(e) => setParam('price', e.target.value)} aria-label="Price range" className={`${field} min-w-0 flex-1 sm:flex-none sm:ml-auto`}>
          <option value="">Any price</option>
          {Object.entries(PRICE_RANGES).map(([key, bounds]) => <option key={key} value={key}>{rangeLabel(bounds)}</option>)}
        </select>
        <select value={sort} onChange={(e) => setParam('sort', e.target.value === defaultSort ? '' : e.target.value)} aria-label="Sort by" className={`${field} min-w-0 flex-1 sm:flex-none`}>
          {Object.entries(PRICE_SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      {searching ? listings && found && (
        <>
          {listings.length === 0 ? (
            <EmptyState>No listings match “{found.query.trim()}”{range ? ' in this price range' : ''}.</EmptyState>
          ) : (
            <>
              <p role="status" className={`text-sm ${muted}`}>
                <span className="font-bold tabular-nums text-slate-900 dark:text-white">{listings.length.toLocaleString()}</span> {listings.length === 1 ? 'listing' : 'listings'}
              </p>
              <ul className={list}>{listings.slice(0, count).map(datedRow)}</ul>
            </>
          )}
          {listings.length > count && (
            <button
              type="button"
              onClick={() => setMore({ list: listKey, count: count + PAGE })}
              className={button}
            >
              Show {Math.min(PAGE, listings.length - count)} more
            </button>
          )}
        </>
      ) : dates.length === 0 ? (
        <EmptyState>No price changes recorded yet. Search to see a card’s current price.</EmptyState>
      ) : byDirection[show].length === 0 ? (
        <EmptyState>No prices {show === 'all' ? 'changed' : `went ${show}`} {date === 'start' ? `since ${day(start.since)}` : `on ${day(date)}`}{range ? ' in this price range' : ''}.</EmptyState>
      ) : (
        <ul className={list}>{byDirection[show].map((m) => row(m))}</ul>
      )}
    </>
  )
}

/** Look up any listing's price, or browse what changed at each scrape. */
export default function PricesPage() {
  return (
    <div className={`${page} max-w-3xl mx-auto flex flex-col gap-4`}>
      <Suspense
        fallback={
          <div className={`${list} motion-safe:animate-pulse`} role="status" aria-label="Loading prices">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-[84px]" />)}
          </div>
        }
      >
        <Prices />
      </Suspense>
    </div>
  )
}
