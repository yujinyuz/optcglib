import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCardById, getCardVariants, queryCards } from '../db'
import { getNextArt } from '../lib/art'
import { useAppStore } from '../store'
import { convert, CURRENCIES, formatMoney, latestPrice, parseRate, printingFor, usePrices, yen, type ArtVariant, type Currency } from '../lib/prices'
import { baseOf, changeCount, exportDeckList, fitGrid, formatDeckList, openDeck, parseDeckList, swapArts, type DeckEntry } from '../lib/deck'
import type { Card } from '../types'
import { getExternalImageUrl } from '../utils'
import CardCard from './CardCard'

const LEGACY_KEY = 'optcg-deck' // the single deck saved before decks had names
const DECKS_KEY = 'optcg-decks'
const ACTIVE_KEY = 'optcg-deck-active'
const DEFAULT_NAME = 'My deck'
const VIEW_KEY = 'optcg-deck-view'
const PRICES_KEY = 'optcg-deck-prices'
const CURRENCY_KEY = 'optcg-deck-currency'
const RATES_KEY = 'optcg-deck-rates'
const ROUND_KEY = 'optcg-deck-round'

const loadDecks = (): Map<string, string> => {
  try {
    const decks = new Map<string, string>(JSON.parse(localStorage.getItem(DECKS_KEY) ?? '[]'))
    if (decks.size) return decks
  } catch { /* unreadable: start over from the old deck */ }
  return new Map([[DEFAULT_NAME, localStorage.getItem(LEGACY_KEY) ?? '']])
}
const storeDecks = (decks: Map<string, string>) => localStorage.setItem(DECKS_KEY, JSON.stringify([...decks]))

const loadCurrency = (): Currency => {
  const saved = localStorage.getItem(CURRENCY_KEY)
  return saved && Object.hasOwn(CURRENCIES, saved) ? (saved as Currency) : 'JPY'
}
const loadRates = (): Partial<Record<Currency, string>> => {
  try {
    return JSON.parse(localStorage.getItem(RATES_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

const button = 'px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#2e303a] hover:bg-slate-100 dark:hover:bg-[#1a1d2e] disabled:opacity-40'
const stepButton = 'w-8 h-8 rounded-lg text-lg leading-none font-bold bg-slate-100 dark:bg-[#25283a] hover:bg-slate-200 dark:hover:bg-[#2e303a] active:scale-95'

const field = 'text-base sm:text-sm rounded-lg px-2 py-1.5 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]'

/** Deck builder: search to add cards, -/+ to adjust, share via URL (?list=...) or import from clipboard. */
export default function DeckPage() {
  const [params, setParams] = useSearchParams()
  const [opened] = useState(() => openDeck(loadDecks(), localStorage.getItem(ACTIVE_KEY), params.get('list')))
  const [entries, setEntries] = useState<DeckEntry[]>(() => parseDeckList(opened.text).entries)
  const [active, setActive] = useState(opened.name) // null: a shared deck that isn't saved here
  const [names, setNames] = useState(() => [...loadDecks().keys()])
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const imageLanguage = useAppStore((state) => state.imageLanguage)
  const showImages = useAppStore((s) => s.loadExternalImages && (!s.isSlowConnection || s.slowConnectionOverride))
  const [cards, setCards] = useState<Record<string, Card | null>>({})
  const [query, setQuery] = useState('')
  const [resultsOpen, setResultsOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  const [results, setResults] = useState<Card[]>([])
  const [message, setMessage] = useState('')
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'compact')

  const [showPrices, setShowPrices] = useState(() => localStorage.getItem(PRICES_KEY) === '1')
  const prices = usePrices()
  const [currency, setCurrency] = useState(loadCurrency)
  const [rates, setRates] = useState(loadRates) // as typed, one per currency
  const [round, setRound] = useState(() => localStorage.getItem(ROUND_KEY) === '1')
  const rateText = rates[currency] ?? ''
  const rate = currency === 'JPY' ? undefined : parseRate(rateText)
  const toLocal = (amount: number) => (rate ? convert(amount, rate, round) : amount)
  const format = (amount: number) => formatMoney(amount, rate ? currency : 'JPY')
  const show = (amount: number) => format(toLocal(amount))

  const text = formatDeckList(entries)
  const deckLabel = active === null ? 'this shared deck' : `"${active}"`
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  const [variants, setVariants] = useState<Record<string, ArtVariant[]>>({})
  const printingOf = (e: DeckEntry) => printingFor(prices, e.id, variants[baseOf(e.id)], e.cid)
  const priceOf = (e: DeckEntry) => {
    const printing = printingOf(e)
    return printing && latestPrice(printing)
  }
  const deckPrice = entries.reduce((sum, e) => sum + (priceOf(e) ?? 0) * e.count, 0)
  // Convert per copy, so the card prices shown add up to the total
  const localDeckPrice = entries.reduce((sum, e) => sum + toLocal(priceOf(e) ?? 0) * e.count, 0)
  const unpriced = entries.filter((e) => priceOf(e) === undefined).reduce((sum, e) => sum + e.count, 0)
  const missing = entries.filter((e) => cards[e.id] === null).map((e) => e.id)

  // Keep the URL shareable and autosave the open deck on this device
  useEffect(() => {
    setParams(text ? { list: text } : {}, { replace: true })
    if (active === null) return
    storeDecks(loadDecks().set(active, text)) // re-read: another tab may have saved other decks
    localStorage.setItem(ACTIVE_KEY, active)
  }, [text, active, setParams])

  // Languages pick the text and image, so refetch everything when either changes
  const languages = `${preferredLanguage}/${imageLanguage}`
  const [cardsLanguages, setCardsLanguages] = useState(languages)
  if (cardsLanguages !== languages) {
    setCardsLanguages(languages)
    setCards({})
  }

  // Fetch only ids we haven't looked up yet
  useEffect(() => {
    const ids = entries.map((e) => e.id).filter((id) => !(id in cards))
    if (!ids.length) return
    let cancelled = false
    Promise.all(ids.map((id) => getCardById(id, preferredLanguage, imageLanguage).then((c) => [id, c] as const)))
      .then((pairs) => { if (!cancelled) setCards((prev) => ({ ...prev, ...Object.fromEntries(pairs) })) })
    return () => { cancelled = true }
  }, [entries, cards, preferredLanguage, imageLanguage])

  // Every art's rarity and packs, to guess which listing matches the art shown
  useEffect(() => {
    if (!showPrices) return
    const ids = [...new Set(entries.map((e) => baseOf(e.id)))].filter((id) => !(id in variants))
    if (!ids.length) return
    let cancelled = false
    Promise.all(ids.map((id) => getCardVariants(id).then((r) => [id, r.variants] as const)))
      .then((pairs) => { if (!cancelled) setVariants((prev) => ({ ...prev, ...Object.fromEntries(pairs) })) })
    return () => { cancelled = true }
  }, [entries, variants, showPrices])

  useEffect(() => {
    if (!query.trim()) return
    let cancelled = false
    const timer = setTimeout(() => {
      queryCards({ search: query, hideVariants: true, limit: 20, offset: 0, preferredLanguage, imageLanguage })
        .then((r) => { if (!cancelled) setResults(r.cards) })
    }, 200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query, preferredLanguage, imageLanguage])

  // Tap outside the search box/results to close the dropdown (phones have no Escape key)
  useEffect(() => {
    if (!resultsOpen) return
    const onDown = (e: PointerEvent) => {
      if (!searchRef.current?.contains(e.target as Node)) setResultsOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [resultsOpen])

  const [shot, setShot] = useState(false)
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    if (!shot) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShot(false) }
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    onResize()
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [shot])

  const flash = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 2500)
  }

  const change = (card: Pick<Card, 'id'> & Partial<Card>, delta: number) => {
    const id = card.id.toUpperCase()
    if ('name' in card) setCards((prev) => ({ ...prev, [id]: card as Card }))
    setEntries((prev) => changeCount(prev, id, delta))
  }

  const switchArt = async (entry: DeckEntry) => {
    const next = await getNextArt(cards[entry.id]!, preferredLanguage, imageLanguage)
    if (!next) return
    const id = next.id.toUpperCase()
    setCards((prev) => ({ ...prev, [id]: next }))
    setEntries((prev) => swapArts(prev, new Map([[entry.id, id]])))
  }

  // Every card with alt art goes to its first alt; if they're all on alts already, back to base
  const withAlts = entries.filter((e) => cards[e.id]?.has_parallel)
  const anyBase = withAlts.some((e) => e.id === baseOf(e.id))
  const toggleAlts = async () => {
    const swaps = await Promise.all(withAlts.filter((e) => (e.id === baseOf(e.id)) === anyBase).map(async (e) =>
      [e.id, anyBase ? await getNextArt(cards[e.id]!, preferredLanguage, imageLanguage) : await getCardById(baseOf(e.id), preferredLanguage, imageLanguage)] as const))
    const next = new Map(swaps.flatMap(([from, card]) => (card ? [[from, card] as const] : [])))
    setCards((prev) => ({ ...prev, ...Object.fromEntries([...next.values()].map((c) => [c.id.toUpperCase(), c])) }))
    setEntries((prev) => swapArts(prev, new Map([...next].map(([from, c]) => [from, c.id.toUpperCase()]))))
  }

  const showDeck = (decks: Map<string, string>, name: string) => {
    setNames([...decks.keys()])
    setActive(name)
    setEntries(parseDeckList(decks.get(name) ?? '').entries)
  }

  const switchDeck = (name: string) => {
    if (active === null && entries.length && !window.confirm('Leave this shared deck without saving it?')) return
    showDeck(loadDecks(), name)
  }

  const saveAs = () => {
    const name = window.prompt('Save this deck as')?.trim()
    if (!name || name === active) return
    const decks = loadDecks()
    if (decks.has(name) && !window.confirm(`Replace your saved deck "${name}"?`)) return
    showDeck(decks.set(name, text), name)
    flash(`Saved as ${name}`)
  }

  const deleteDeck = () => {
    if (active === null || !window.confirm(`Delete "${active}"?`)) return
    const decks = loadDecks()
    decks.delete(active)
    if (!decks.size) decks.set(DEFAULT_NAME, '')
    storeDecks(decks)
    showDeck(decks, [...decks.keys()][0])
  }

  const importFromClipboard = async () => {
    let clip: string | null
    try {
      clip = await navigator.clipboard.readText()
    } catch {
      clip = window.prompt('Paste your deck list (e.g. 4xOP16-002, one per line)') // clipboard read blocked/unsupported
    }
    if (!clip) return
    const parsed = parseDeckList(clip)
    if (!parsed.entries.length) return flash('No deck list found in clipboard')
    if (entries.length && !window.confirm(`Replace the cards in ${deckLabel}?`)) return
    setEntries(parsed.entries)
    flash(parsed.invalid.length ? `Imported, skipped: ${parsed.invalid.join(', ')}` : `Imported ${parsed.entries.length} cards`)
  }

  const copy = async (what: 'link' | 'list') => {
    await navigator.clipboard.writeText(what === 'link' ? window.location.href : exportDeckList(entries))
    flash(what === 'link' ? 'Share link copied' : 'Deck list copied')
  }

  const pickView = (v: 'grid' | 'compact') => {
    setView(v)
    localStorage.setItem(VIEW_KEY, v)
  }

  // compact: the count is shown as a badge on the image instead
  const controls = (e: DeckEntry, card: Card, compact = false) => (
    <>
      <button className={stepButton} onClick={() => change(e, -1)} aria-label={`Remove one ${card.name}`}>−</button>
      {!compact && <span className="w-6 text-center font-bold tabular-nums" aria-label="Copies">{e.count}</span>}
      <button className={stepButton} onClick={() => change(e, 1)} aria-label={`Add one ${card.name}`}>+</button>
      {card.has_parallel && (
        <button className={`${stepButton} text-sm`} onClick={() => switchArt(e)} aria-label={`Switch art for ${card.name}`} title="Switch art">⇄</button>
      )}
    </>
  )

  const priceLabel = (e: DeckEntry) => {
    if (!showPrices) return null
    const price = priceOf(e)
    const printings = prices?.cards[baseOf(e.id)] ?? []
    if (printings.length > 1) return (
      <select
        value={printingOf(e)?.cid}
        onChange={(ev) => { const cid = ev.target.value; setEntries((prev) => prev.map((x) => (x.id === e.id ? { ...x, cid } : x))) }}
        aria-label={`Price for ${cards[e.id]?.name ?? e.id}`}
        className="w-full text-base sm:text-xs tabular-nums rounded py-0.5 text-slate-600 dark:text-[#94a3b8] bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]"
      >
        {printings.map((p) => <option key={p.cid} value={p.cid}>{show(latestPrice(p))} · {p.rarity} · {p.name_en ?? p.name}</option>)}
      </select>
    )
    return (
      <div className="text-center text-xs tabular-nums text-slate-600 dark:text-[#94a3b8]">
        {price === undefined ? 'No price' : <>{show(price)}{e.count > 1 && <span className="text-slate-400 dark:text-[#64748b]"> ×{e.count}</span>}</>}
      </div>
    )
  }

  const togglePrices = () => {
    setShowPrices(!showPrices)
    localStorage.setItem(PRICES_KEY, showPrices ? '0' : '1')
  }

  const pickCurrency = (c: Currency) => {
    setCurrency(c)
    localStorage.setItem(CURRENCY_KEY, c)
  }

  const changeRate = (value: string) => {
    const next = { ...rates, [currency]: value }
    setRates(next)
    localStorage.setItem(RATES_KEY, JSON.stringify(next))
  }

  const toggleRound = () => {
    setRound(!round)
    localStorage.setItem(ROUND_KEY, round ? '0' : '1')
  }

  const tile = (e: DeckEntry, card: Card) => (
    <>
      {showImages && card.img_url ? (
        <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-full h-full object-cover" />
      ) : (
        <span className="p-1.5 text-xs text-left block">
          <span className="font-mono text-slate-500 dark:text-[#64748b]">{card.id}</span><br />{card.name}
        </span>
      )}
      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-slate-900/85 text-white text-xs font-bold">×{e.count}</span>
    </>
  )

  if (shot) {
    const shown = entries.filter((e) => cards[e.id])
    const withPrice = showPrices && !!prices
    // 8px padding each side, 6px gap, up to 3 text lines (number, price, subtotal): grow cards until the whole deck just fits the screen
    // The price summary takes 48px (two 20px lines and an 8px gap)
    const { cols, size } = fitGrid(shown.length, viewport.w - 16, viewport.h - 16 - (withPrice ? 48 : 0), 6, withPrice ? 50 : 18)
    return (
    <div className="fixed inset-0 z-50 overflow-y-auto p-2 flex bg-slate-50 dark:bg-[#0f1117]" onClick={() => setShot(false)}>
      <div className="m-auto min-w-80">
        {withPrice && (
          <div className="mb-2 h-10 text-xs leading-5 tabular-nums text-slate-600 dark:text-[#94a3b8]">
            <div className="flex justify-between text-base leading-5 font-bold text-slate-900 dark:text-white">
              <span>{total} cards</span>
              <span>{format(localDeckPrice)}</span>
            </div>
            <div className="flex justify-between">
              <span>{rate && `¥1 = ${rate} ${currency} · `}Yuyu-Tei {prices.updated}</span>
              {unpriced > 0 && <span className="text-amber-700 dark:text-amber-300">{unpriced} without price</span>}
            </div>
          </div>
        )}
        <div className="grid justify-center gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)` }}>
        {shown.map((e) => (
          <div key={e.id}>
            <div className="relative aspect-[5/7] rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1a1d2e]">
              {tile(e, cards[e.id]!)}
            </div>
            <div className="mt-0.5 h-4 text-center font-mono text-xs leading-4 truncate text-slate-600 dark:text-[#94a3b8]">{baseOf(e.id)}</div>
            {withPrice && (
              <div className="h-8 text-center text-xs leading-4 tracking-tight tabular-nums text-slate-600 dark:text-[#94a3b8]">
                {priceOf(e) === undefined ? '—' : (
                  <div className="truncate font-bold text-slate-900 dark:text-white">{show(priceOf(e)!)}</div>
                )}
                {priceOf(e) !== undefined && e.count > 1 && (
                  <div className="truncate text-[10px] sm:text-xs leading-4 sm:leading-4">{format(toLocal(priceOf(e)!) * e.count)} all</div>
                )}
              </div>
            )}
          </div>
        ))}
        </div>
      </div>
    </div>
    )
  }

  const countOf = (id: string) => entries.filter((e) => baseOf(e.id) === baseOf(id.toUpperCase())).reduce((sum, e) => sum + e.count, 0)

  return (
    <div className="px-4 sm:px-6 py-6 space-y-4">
      <div className="relative" ref={searchRef}>
        <input
          type="search"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setResultsOpen(true) }}
          onFocus={() => setResultsOpen(true)}
          onKeyDown={(e) => { if (e.key === 'Escape') setResultsOpen(false) }}
          placeholder="Search cards to add (name, effect, OP16-002)…"
          aria-label="Search cards to add"
          className="w-full text-base sm:text-sm rounded-lg px-3 py-2 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]"
        />
        {resultsOpen && query.trim() && results.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-30 mt-1 shadow-lg max-h-[50vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e] divide-y divide-slate-100 dark:divide-[#25283a]">
            {results.map((card) => (
              <li key={card.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                {showImages && card.img_url && (
                  <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-10 aspect-[5/7] object-cover rounded shrink-0 bg-slate-100 dark:bg-[#25283a]" />
                )}
                <button className="flex-1 min-w-0 text-left truncate hover:underline" onClick={() => useAppStore.getState().setSelectedCard(card)}>
                  <span className="font-mono text-xs text-slate-500 dark:text-[#64748b]">{card.id}</span> {card.name}
                  <span className="text-xs text-slate-400 dark:text-[#64748b]"> · {card.category}</span>
                </button>
                {countOf(card.id) > 0 && <span className="text-xs font-bold">×{countOf(card.id)}</span>}
                <button className={stepButton} onClick={() => change(card, 1)} aria-label={`Add ${card.name}`}>+</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={`${field} max-w-48`} value={active ?? ''} onChange={(e) => switchDeck(e.target.value)} aria-label="Deck">
          {active === null && <option value="" disabled>Shared deck (not saved)</option>}
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <button className={button} onClick={saveAs}>Save as…</button>
        <button className={button} disabled={active === null} onClick={deleteDeck}>Delete deck</button>
        <button className={button} onClick={importFromClipboard}>Import from clipboard</button>
        <button className={button} disabled={!entries.length} onClick={() => copy('link')}>Copy share link</button>
        <button className={button} disabled={!entries.length} onClick={() => copy('list')}>Copy list</button>
        <button className={button} disabled={!entries.length} onClick={() => { if (window.confirm(`Clear all cards from ${deckLabel}?`)) setEntries([]) }}>Clear</button>
        <button className={button} disabled={!entries.length} onClick={() => setShot(true)} title="Tap anywhere or press Esc to exit">Screenshot mode</button>
        <span className="text-sm text-slate-600 dark:text-[#94a3b8]">
          <span className="font-medium text-slate-900 dark:text-white">{total}</span> cards
        </span>
        <button className={button} aria-pressed={showPrices} disabled={!prices} onClick={togglePrices}>
          {showPrices ? 'Hide prices' : 'Show prices'}
        </button>
        {showPrices && prices && (
          <select className={field} value={currency} onChange={(e) => pickCurrency(e.target.value as Currency)} aria-label="Currency">
            {['JPY', ...Object.keys(CURRENCIES)].map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
        {showPrices && prices && currency !== 'JPY' && (
          <>
            <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-[#94a3b8]">
              Rate ¥1 =
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                list={currency === 'PHP' ? 'php-rates' : undefined}
                value={rateText}
                onChange={(e) => changeRate(e.target.value)}
                onFocus={(e) => e.target.select()}
                aria-invalid={rateText.trim() !== '' && !rate}
                placeholder={currency === 'PHP' ? '0.4' : 'rate'}
                className={`${field} w-20 tabular-nums aria-invalid:border-red-500`}
              />
            </label>
            <datalist id="php-rates">
              {['0.2', '0.25', '0.3', '0.4'].map((r) => <option key={r} value={r} />)}
            </datalist>
            <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-[#94a3b8]">
              <input type="checkbox" checked={round} onChange={toggleRound} />
              Round off
            </label>
          </>
        )}
        <button className={button} disabled={!withAlts.length} onClick={toggleAlts}>
          {anyBase || !withAlts.length ? 'Use alt arts' : 'Use base arts'}
        </button>
        {showPrices && prices && entries.length > 0 && (
          <span className="text-sm text-slate-600 dark:text-[#94a3b8]" title={`Yuyu-Tei price of the printing selected on each card (best guess unless you pick one), as of ${prices.updated}`}>
            <span className="font-medium text-slate-900 dark:text-white tabular-nums">{format(localDeckPrice)}</span> total
            {rate && <span className="tabular-nums"> ({yen.format(deckPrice)})</span>}
            {unpriced > 0 && <span className="text-amber-700 dark:text-amber-300"> ({unpriced} without price)</span>}
            <span className="text-xs text-slate-400 dark:text-[#64748b]"> · Yuyu-Tei, {prices.updated}</span>
          </span>
        )}
        <span className="ml-auto inline-flex rounded-lg border border-slate-200 dark:border-[#2e303a] overflow-hidden text-sm" role="group" aria-label="View">
          {(['grid', 'compact'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => pickView(v)}
              className={`px-3 py-1.5 capitalize ${view === v ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'hover:bg-slate-100 dark:hover:bg-[#1a1d2e]'}`}
            >
              {v}
            </button>
          ))}
        </span>
        <span role="status" className="text-sm text-emerald-600 dark:text-emerald-400">{message}</span>
      </div>

      {missing.length > 0 && (
        <div role="alert" className="text-sm text-amber-700 dark:text-amber-300">Not found: {missing.join(', ')}</div>
      )}

      {entries.length === 0 && (
        <div className="mt-12 text-center text-sm text-slate-500 dark:text-[#64748b]">
          Search above to add cards, or import a list like <code>4xOP16-002</code> from your clipboard.
        </div>
      )}

      {view === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {entries.map((e) => cards[e.id] && (
            <div key={e.id} className="flex flex-col gap-1.5">
              <CardCard card={cards[e.id]!} />
              <div className="flex items-center justify-center gap-3">{controls(e, cards[e.id]!)}</div>
              {priceLabel(e)}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2">
          {entries.map((e) => {
            const card = cards[e.id]
            if (!card) return null
            return (
              <div key={e.id} className="flex flex-col gap-1">
                <button
                  className="relative aspect-[5/7] rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1a1d2e] hover:-translate-y-0.5 transition-transform"
                  onClick={() => useAppStore.getState().setSelectedCard(card)}
                  aria-label={card.name}
                >
                  {tile(e, card)}
                </button>
                <div className="flex items-center justify-center gap-1">{controls(e, card, true)}</div>
                {priceLabel(e)}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
