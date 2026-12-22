import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getCardById, getCardVariants, queryCards } from '../db'
import { artFor, changesSinceStart, latestPrice, pct, PRICE_RANGES, PRICE_SORTS, priceChanges, pricesPromise, searchPrices, splitPriceSearch, type PriceData, type PriceMove, type PriceRange, type PriceSort } from '../lib/prices'
import { searchHint } from '../lib/searchHint'
import { useCurrency } from '../lib/useCurrency'
import { useAppStore } from '../store'
import type { Card } from '../types'
import { getExternalImageUrl } from '../utils'
import CurrencyPicker from './CurrencyPicker'
import { Change } from './PriceLinks'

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
const muted = 'text-slate-600 dark:text-[#94a3b8]'
const list = 'rounded-lg border border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e] divide-y divide-slate-100 dark:divide-[#25283a] overflow-hidden'

const select = 'min-w-0 min-h-11 sm:min-h-9 text-base sm:text-sm rounded-lg px-2 py-1.5 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a] focus-visible:outline-2 focus-visible:outline-[#3b82f6]'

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
  const navigate = useNavigate()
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
        onClick={() => (card ? setSelectedCard(card) : navigate(`/c/${baseId}`))}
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

  if (!data || !start) return <p className={`text-sm ${muted}`}>Prices couldn’t be loaded. Check your connection, then reload the page.</p>

  const dates = [...byDate.keys()]
  const date = [...dates, 'start'].find((d) => d === params.get('date')) ?? dates[0]
  const show = (['up', 'down'] as const).find((s) => s === params.get('show')) ?? 'all'
  const searching = !!query.trim()
  const defaultSort: PriceSort = searching ? 'high' : 'yen'
  const sort = (Object.keys(PRICE_SORTS) as PriceSort[]).find((s) => s === params.get('sort')) ?? defaultSort
  const range = (Object.keys(PRICE_RANGES) as PriceRange[]).find((r) => r === params.get('price'))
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
        <div className="relative">
          <svg className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${muted}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            defaultValue={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} // hides the phone keyboard
            placeholder={`${searchHint}, or nami sp`}
            aria-label="Search prices"
            className="w-full h-11 sm:h-9 pl-9 pr-11 text-base sm:text-sm rounded-lg bg-white dark:bg-[#1a1d2e] placeholder-slate-500 dark:placeholder-[#94a3b8] border border-slate-300 dark:border-[#3a3d4a] focus:outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/40"
          />
          {query && (
            <button
              type="button"
              className={`absolute right-0 top-0 h-full w-11 sm:w-9 flex items-center justify-center rounded-lg ${muted} hover:text-slate-900 dark:hover:text-white`}
              onClick={() => { inputRef.current!.value = ''; inputRef.current!.focus(); search('') }}
              aria-label="Clear search"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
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
          <summary className="flex items-center gap-1.5 min-h-11 sm:min-h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-sm font-bold text-slate-900 dark:text-white">
            Watching <span className={`font-normal tabular-nums ${muted}`}>{watching.length}</span>
            <svg className={`w-4 h-4 transition-transform motion-reduce:transition-none group-open:rotate-180 ${muted}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </summary>
          <ul className={list}>{watching.map(datedRow)}</ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!searching && dates.length > 0 && (
          <div className="flex w-full sm:w-auto gap-2">
            <span className="flex-1 inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#25283a] text-sm font-medium" role="group" aria-label="Show">
              {(['all', 'up', 'down'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={show === s}
                  onClick={() => setParam('show', s === 'all' ? '' : s)}
                  className={`flex-1 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-3 h-10 sm:h-8 rounded-md capitalize transition-colors ${show === s ? 'bg-white dark:bg-[#0f1117] shadow-sm text-slate-900 dark:text-white' : `${muted} hover:text-slate-900 dark:hover:text-white`}`}
                >
                  {s} <span className="tabular-nums font-normal">{byDirection[s].length}</span>
                </button>
              ))}
            </span>
            <select value={date} onChange={(e) => setParam('date', e.target.value === dates[0] ? '' : e.target.value)} aria-label="Changes on" className={select}>
              {dates.map((d) => <option key={d} value={d}>{day(d, year)}</option>)}
              <option value="start">Since {day(start.since, year)}</option>
            </select>
          </div>
        )}
        <select value={range ?? ''} onChange={(e) => setParam('price', e.target.value)} aria-label="Price range" className={`${select} flex-1 sm:flex-none sm:ml-auto`}>
          <option value="">Any price</option>
          {Object.entries(PRICE_RANGES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setParam('sort', e.target.value === defaultSort ? '' : e.target.value)} aria-label="Sort by" className={`${select} flex-1 sm:flex-none`}>
          {Object.entries(PRICE_SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      {searching ? listings && found && (
        <>
          <p role="status" className={`text-sm ${muted}`}>
            {listings.length === 0
              ? `No listings match “${found.query.trim()}”${range ? ' in this price range' : ''}.`
              : `${listings.length} ${listings.length === 1 ? 'listing' : 'listings'}`}
          </p>
          {listings.length > 0 && <ul className={list}>{listings.slice(0, count).map(datedRow)}</ul>}
          {listings.length > count && (
            <button
              type="button"
              onClick={() => setMore({ list: listKey, count: count + PAGE })}
              className="min-h-11 rounded-lg px-4 text-sm font-medium border border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e] hover:bg-slate-50 dark:hover:bg-[#25283a] focus-visible:outline-2 focus-visible:outline-[#3b82f6]"
            >
              Show {Math.min(PAGE, listings.length - count)} more
            </button>
          )}
        </>
      ) : dates.length === 0 ? (
        <p className={`text-sm ${muted}`}>No price changes recorded yet. Search to see a card’s current price.</p>
      ) : byDirection[show].length === 0 ? (
        <p className={`text-sm ${muted}`}>No prices {show === 'all' ? 'changed' : `went ${show}`} {date === 'start' ? `since ${day(start.since)}` : `on ${day(date)}`}{range ? ' in this price range' : ''}.</p>
      ) : (
        <ul className={list}>{byDirection[show].map((m) => row(m))}</ul>
      )}
    </>
  )
}

/** Look up any listing's price, or browse what changed at each scrape. */
export default function PricesPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col gap-4">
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
