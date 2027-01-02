import { useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { getCardById, getCardVariants, queryCards } from '../db'
import { getNextArt } from '../lib/art'
import { useAppStore } from '../store'
import { artFor, latestPrice, priciest, printingFor, usePrices, type ArtVariant } from '../lib/prices'
import { useCurrency } from '../lib/useCurrency'
import { reconcile, useBackClose } from '../lib/backClose'
import { button, divider, field, menuItem, muted, page, popover, primaryButton, sectionTitle } from '../lib/ui'
import { ACTIVE_KEY, DEFAULT_NAME, baseOf, changeCount, countCopies, deckWarnings, exportDeckList, fitGrid, formatDeckList, groupDeck, loadDecks, openDeck, parseDeckList, storeDecks, swapArts, type DeckEntry } from '../lib/deck'
import { COLOR_HEX, type Card } from '../types'
import { getExternalImageUrl } from '../utils'
import CardCard from './CardCard'
import CurrencyPicker from './CurrencyPicker'
import SkeletonCard from './SkeletonCard'
import { EmptyState, Icon, Menu, SearchField, Segmented, Stepper, Toast } from './ui'

const VIEW_KEY = 'optcg-deck-view'
const PRICES_KEY = 'optcg-deck-prices'

const compactGrid = 'grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2'

const VIEWS = ['grid', 'compact', 'grouped'] as const
type View = (typeof VIEWS)[number]

/** Deck builder: search to add cards, -/+ to adjust, share via URL (?list=...) or import from clipboard. */
export default function DeckPage() {
  const [params, setParams] = useSearchParams()
  // A list this page put in the URL itself names its deck, which may have changed since: open the deck, not the old list
  const { state } = useLocation()
  const [opened] = useState(() => {
    const decks = loadDecks()
    return decks.has(state?.deck) ? openDeck(decks, state.deck, null) : openDeck(decks, localStorage.getItem(ACTIVE_KEY), params.get('list'))
  })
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
  const [results, setResults] = useState<{ query: string; cards: Card[]; total: number } | null>(null) // query: what they answer, which lags the box
  const [message, setMessage] = useState<{ text: string; undo?: { before: DeckEntry[]; after: DeckEntry[] } } | null>(null)
  const latestEntries = useRef(entries) // for replaceDeck after an await
  useEffect(() => { latestEntries.current = entries }, [entries])
  const [view, setView] = useState<View>(() => VIEWS.find((v) => v === localStorage.getItem(VIEW_KEY)) ?? 'compact')

  const [showPrices, setShowPrices] = useState(() => localStorage.getItem(PRICES_KEY) === '1')
  const prices = usePrices()
  const currency = useCurrency()
  const { rate, toLocal, format, show } = currency

  const text = formatDeckList(entries)
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  const [variants, setVariants] = useState<Record<string, ArtVariant[]>>({})
  const printingOf = (e: DeckEntry) => printingFor(prices, e.id, variants[baseOf(e.id)], e.cid)
  const priceOf = (e: DeckEntry) => {
    const printing = printingOf(e)
    return printing && latestPrice(printing)
  }
  // Convert per copy, so the card prices shown add up to the total
  const localDeckPrice = entries.reduce((sum, e) => sum + toLocal(priceOf(e) ?? 0) * e.count, 0)
  const unpriced = entries.filter((e) => priceOf(e) === undefined).reduce((sum, e) => sum + e.count, 0)
  const groups = groupDeck(entries, cards)
  const leaders = groups.find((g) => g.category === 'Leader')
  const mainGroups = groups.filter((g) => g !== leaders)
  const mainCount = total - (leaders?.count ?? 0)
  // Wait for every card, or a loading deck would claim it has no leader
  const warnings = entries.length > 0 && entries.every((e) => e.id in cards) ? deckWarnings(entries, cards) : []
  const curve = Array.from({ length: 11 }, (_, cost) => mainGroups.flatMap((g) => g.entries)
    .filter((e) => Math.min(cards[e.id]!.cost ?? 0, 10) === cost).reduce((sum, e) => sum + e.count, 0))
  const grouped = view === 'grouped'
  const listed = grouped ? groups.flatMap((g) => g.entries) : entries.filter((e) => cards[e.id])
  const loadingDeck = entries.length > 0 && entries.every((e) => !(e.id in cards))
  const missing = entries.filter((e) => cards[e.id] === null).map((e) => e.id)

  // Keep the URL shareable and autosave the open deck on this device
  useEffect(() => {
    setParams(text ? { list: text } : {}, { replace: true, state: active === null ? null : { deck: active } })
    reconcile() // a card open on top keeps its own address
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
        .then((r) => { if (!cancelled) setResults({ query, ...r }) })
    }, 200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query, preferredLanguage, imageLanguage])

  // Tap outside the search results to close them (phones have no Escape key)
  useEffect(() => {
    if (!resultsOpen) return
    const onDown = (e: PointerEvent) => {
      if (!searchRef.current?.contains(e.target as Node)) setResultsOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [resultsOpen])

  const [shot, setShot] = useState(false)
  useBackClose(shot, () => setShot(false))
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
    const next = { text: msg }
    setMessage(next)
    setTimeout(() => setMessage((m) => (m === next ? null : m)), 2500)
  }

  // Undo is offered until the deck changes again, so it can't wipe later edits
  const replaceDeck = (update: (prev: DeckEntry[]) => DeckEntry[], msg: string) => {
    const before = latestEntries.current
    const after = update(before)
    const next = { text: msg, undo: { before, after } }
    setEntries(after)
    setMessage(next)
    setTimeout(() => setMessage((m) => (m === next ? null : m)), 10000)
  }

  const change = (card: Pick<Card, 'id'>, delta: number) => setEntries((prev) => changeCount(prev, card.id.toUpperCase(), delta))

  // The card view adds to whatever deck is on screen
  useEffect(() => {
    useAppStore.setState({ deckPage: { name: active, entries, change } })
    return () => useAppStore.setState({ deckPage: null })
  }, [active, entries])

  const switchArt = async (entry: DeckEntry) => {
    const next = await getNextArt(cards[entry.id]!, preferredLanguage, imageLanguage)
    if (!next) return
    const id = next.id.toUpperCase()
    setCards((prev) => ({ ...prev, [id]: next }))
    setEntries((prev) => swapArts(prev, new Map([[entry.id, { id }]])))
  }

  // Every card goes to its priciest listing and that listing's art (first alt when unpriced); if all are there already, back to base
  const blingable = entries.filter((e) => cards[e.id] && (cards[e.id]!.has_parallel || priciest(prices, baseOf(e.id))))
  const isMaxed = (e: DeckEntry) => {
    const top = priciest(prices, baseOf(e.id))
    return top ? e.cid === top.cid : e.id !== baseOf(e.id)
  }
  const allMaxed = blingable.length > 0 && blingable.every(isMaxed)
  const toggleBling = async () => {
    const swaps = await Promise.all(blingable.filter((e) => allMaxed || !isMaxed(e)).map(async (e) => {
      const base = baseOf(e.id)
      const top = allMaxed ? undefined : priciest(prices, base)
      let card: Card | null
      if (allMaxed || top) {
        const id = top ? artFor(prices, top, (await getCardVariants(base)).variants) : base
        card = await getCardById((id ?? e.id).toUpperCase(), preferredLanguage, imageLanguage)
      } else card = await getNextArt(cards[e.id]!, preferredLanguage, imageLanguage)
      return [e.id, card ?? cards[e.id]!, top?.cid] as const
    }))
    setCards((prev) => ({ ...prev, ...Object.fromEntries(swaps.map(([, c]) => [c.id.toUpperCase(), c])) }))
    replaceDeck((prev) => swapArts(prev, new Map(swaps.map(([from, c, cid]) => [from, { id: c.id.toUpperCase(), cid }]))), allMaxed ? 'Switched to base arts' : 'Deck maxed out')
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
    replaceDeck(() => parsed.entries, parsed.invalid.length ? `Imported, skipped: ${parsed.invalid.join(', ')}` : `Imported ${parsed.entries.length} cards`)
  }

  const copy = (content: string, done: string) =>
    navigator.clipboard.writeText(content).then(() => flash(done), () => flash('Couldn’t copy. Allow clipboard access, then try again.'))

  const copyLink = () => copy(window.location.href, 'Share link copied')

  // OPTCGSim reads "4xOP16-002" lines and only knows base ids; leader first, as its own deck files have it
  const exportToSim = () => {
    const isLeader = (e: DeckEntry) => Number(cards[e.id]?.category === 'Leader')
    copy(exportDeckList([...entries].sort((a, b) => isLeader(b) - isLeader(a))), 'Copied for the sim, base arts only')
  }

  const pickView = (v: View) => {
    setView(v)
    localStorage.setItem(VIEW_KEY, v)
  }

  const steps = (card: Pick<Card, 'id' | 'name'>, count: number, className?: string) => (
    <Stepper name={card.name} onChange={(delta) => change(card, delta)} className={className}>{count}</Stepper>
  )

  // Sits on the card image; the invisible edge makes it a 44px target
  const artButton = (e: DeckEntry, card: Card) => card.has_parallel && (
    <button
      className="absolute bottom-1.5 right-1.5 z-10 w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-slate-900/85 text-white hover:bg-slate-700 active:scale-95 transition-all after:absolute after:-inset-1"
      onClick={() => switchArt(e)}
      aria-label={`Switch art for ${card.name}`}
      title="Switch art"
    >
      <Icon name="swap" className="rotate-90" />
    </button>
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
        className="w-full min-h-11 sm:min-h-0 truncate text-base sm:text-xs tabular-nums rounded-lg py-0.5 text-slate-600 dark:text-[#94a3b8] bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]"
      >
        {printings.map((p) => <option key={p.cid} value={p.cid}>{show(latestPrice(p))} · {p.rarity} · {p.name_en ?? p.name}</option>)}
      </select>
    )
    return (
      <div className="text-center text-xs tabular-nums text-slate-600 dark:text-[#94a3b8]">
        {price === undefined ? 'No price' : <>{show(price)}{e.count > 1 && <span className="text-slate-600 dark:text-[#94a3b8]"> ×{e.count}</span>}</>}
      </div>
    )
  }

  const togglePrices = () => {
    setShowPrices(!showPrices)
    localStorage.setItem(PRICES_KEY, showPrices ? '0' : '1')
  }

  const tile = (card: Card) => (
    <>
      {showImages && card.img_url ? (
        <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-full h-full object-cover" />
      ) : (
        <span className="p-1.5 text-xs text-left block">
          <span className="font-mono text-slate-600 dark:text-[#94a3b8]">{card.base_id}</span><br />{card.name}
        </span>
      )}
    </>
  )

  const compactCard = (e: DeckEntry, card: Card) => (
    <div key={e.id} className="flex flex-col gap-1">
      <div className="relative">
        <button
          className="block w-full aspect-[5/7] rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1a1d2e] hover:-translate-y-0.5 transition-transform"
          onClick={() => useAppStore.getState().setSelectedCard(card)}
          aria-label={card.name}
        >
          {tile(card)}
        </button>
        {artButton(e, card)}
      </div>
      {steps({ id: e.id, name: card.name }, e.count)}
      {priceLabel(e)}
    </div>
  )

  if (shot) {
    const shown = listed
    const withPrice = showPrices && !!prices
    // 8px padding each side, 6px gap, up to 3 text lines (number, price, subtotal): grow cards until the whole deck just fits the screen
    // The price summary takes 48px (two 20px lines and an 8px gap)
    const { cols, size } = fitGrid(shown.length, viewport.w - 16, viewport.h - 16 - (withPrice ? 48 : 0), 6, withPrice ? 50 : 18)
    return (
    <div className="fixed inset-0 z-50 overflow-y-auto p-2 flex animate-[modalOverlayIn_150ms_var(--ease-out-quart)] bg-slate-50 dark:bg-[#0f1117]" onClick={() => setShot(false)}>
      <div className="m-auto min-w-80">
        {withPrice && (
          <div className="mb-2 h-10 text-xs leading-5 tabular-nums text-slate-600 dark:text-[#94a3b8]">
            <div className="flex justify-between text-base leading-5 font-bold text-slate-900 dark:text-white">
              <span>{total} cards</span>
              <span>{format(localDeckPrice)}</span>
            </div>
            <div className="flex justify-between">
              <span>{rate && `¥1 = ${rate} ${currency.currency} · `}Yuyu-Tei {prices.updated}</span>
              {unpriced > 0 && <span className="text-amber-700 dark:text-amber-300">{unpriced} without price</span>}
            </div>
          </div>
        )}
        <div className="grid justify-center gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)` }}>
        {shown.map((e) => (
          <div key={e.id}>
            <div className="relative aspect-[5/7] rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1a1d2e]">
              {tile(cards[e.id]!)}
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-slate-900/85 text-white text-xs font-bold">×{e.count}</span>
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

  const searchResult = (card: Card) => {
    const count = countCopies(entries, card.id)
    const printing = showPrices ? printingFor(prices, card.id) : undefined
    const facts = [card.category, card.cost !== null && `${card.category === 'Leader' ? 'Life' : 'Cost'} ${card.cost}`, card.power !== null && `${card.power} power`]
    return (
      <li key={card.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-[#25283a]/50">
        <button className="flex flex-1 min-w-0 items-center gap-3 text-left" onClick={() => useAppStore.getState().setSelectedCard(card)}>
          {showImages && card.img_url && (
            <img src={getExternalImageUrl(card.img_url)} alt="" loading="lazy" className="w-12 aspect-[5/7] object-cover rounded shrink-0 bg-slate-100 dark:bg-[#25283a]" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold text-slate-900 dark:text-white">{card.name}</span>
            <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#94a3b8]">
              {card.colors.map((c) => <span key={c} role="img" aria-label={c} title={c} className="w-2.5 h-2.5 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/30" style={{ background: COLOR_HEX[c] }} />)}
              <span className="font-mono">{card.base_id}</span>
              {printing && <span className="tabular-nums">{show(latestPrice(printing))}</span>}
            </span>
            <span className="block text-xs text-slate-600 dark:text-[#94a3b8]">{facts.filter(Boolean).join(' · ')}</span>
          </span>
        </button>
        {count > 0 ? steps(card, count, 'w-28 sm:w-24 shrink-0') : (
          <button className={`${button} w-28 sm:w-24 sm:min-h-8 py-0 shrink-0`} onClick={() => change(card, 1)} aria-label={`Add ${card.name}`}><Icon name="plus" />Add</button>
        )}
      </li>
    )
  }

  return (
    <div className={`${page} flex flex-col gap-4`}>
      <div className="flex items-center gap-2">
        <select className={`${field} flex-1 sm:flex-none sm:w-64 min-w-0 truncate font-bold`} value={active ?? ''} onChange={(e) => switchDeck(e.target.value)} aria-label="Deck">
          {active === null && <option value="" disabled>Shared deck (not saved)</option>}
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {active === null && <button className={primaryButton} onClick={saveAs}>Save</button>}
        <button className={`${button} min-w-11 sm:ml-auto`} disabled={!entries.length} onClick={copyLink} aria-label="Share" title="Copy share link"><Icon name="share" /><span className="hidden sm:inline">Share</span></button>
        <button className={`${button} min-w-11`} disabled={!entries.length} onClick={() => setShot(true)} aria-label="Fit to screen" title="Show the whole deck on one screen; tap anywhere or press Esc to exit"><Icon name="fit" /><span className="hidden sm:inline">Fit to screen</span></button>
        <Menu label="More" icon="more" buttonClass={`${button} w-11 sm:w-9 px-0`} className="w-56">
          {(close) => (
            <div onClick={close}>
              <button className={menuItem} onClick={saveAs}><Icon name="save" />Save as…</button>
              <button className={menuItem} onClick={importFromClipboard}><Icon name="paste" />Import from Sim</button>
              <button className={menuItem} disabled={!entries.length} onClick={exportToSim}><Icon name="share" />Export to Sim</button>
              <div className={divider} />
              <button className={`${menuItem} text-red-700 dark:text-red-400`} disabled={!entries.length} onClick={() => replaceDeck(() => [], 'Cards cleared')}><Icon name="close" />Clear cards</button>
              <button className={`${menuItem} text-red-700 dark:text-red-400`} disabled={active === null} onClick={deleteDeck}><Icon name="trash" />Delete deck</button>
            </div>
          )}
        </Menu>
      </div>

      {/* Phones pin only the search; wider screens pin the whole row */}
      <div className="contents sm:flex sm:items-center sm:gap-2 sm:sticky sm:top-0 sm:z-20 sm:-mx-6 sm:px-6 sm:-my-2 sm:py-2 sm:bg-slate-50 sm:dark:bg-[#0f1117]">
        <div className="sticky top-0 z-20 -mx-4 px-4 -my-2 py-2 bg-slate-50 dark:bg-[#0f1117] sm:static sm:m-0 sm:p-0 sm:flex-1 sm:max-w-2xl">
          <div className="relative" ref={searchRef} onKeyDown={(e) => { if (e.key === 'Escape') setResultsOpen(false) }}>
            <SearchField
              value={query}
              onChange={(e) => { setQuery(e.target.value); setResultsOpen(true) }}
              onFocus={() => setResultsOpen(true)}
              placeholder="Add cards by name, effect or number"
              aria-label="Search cards to add"
              busy={!!query.trim() && results?.query !== query}
              onClear={query ? () => setQuery('') : undefined}
            />
            {resultsOpen && query.trim() && results && (results.cards.length > 0 || results.query === query) && (
              <div className={`absolute left-0 right-0 top-full mt-1 max-h-[60dvh] animate-[modalOverlayIn_100ms_var(--ease-out-quart)] overflow-y-auto overscroll-contain text-sm ${popover}`}>
                {results.cards.length === 0 ? (
                  <p className="px-3 py-4 text-slate-600 dark:text-[#94a3b8]">No cards match “{query.trim()}”.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#25283a]">
                    {results.cards.map(searchResult)}
                  </ul>
                )}
                {results.total > results.cards.length && (
                  <p className="px-3 py-2 text-xs border-t border-slate-100 dark:border-[#25283a] text-slate-600 dark:text-[#94a3b8]">
                    First {results.cards.length} of {results.total}. Keep typing to narrow it down.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:contents">
          <button
            className={button}
            aria-pressed={showPrices}
            disabled={!prices}
            onClick={togglePrices}
          >
            <Icon name="price" className="hidden sm:block" />Prices
          </button>
          <button className={button} disabled={!blingable.length} onClick={toggleBling}>
            <Icon name="bling" className="hidden sm:block" />{allMaxed ? 'Use base arts' : 'Max bling'}
          </button>
          <Segmented
            label="View"
            value={view}
            options={VIEWS.map((v) => ({ value: v, title: v[0].toUpperCase() + v.slice(1), label: <><Icon name={v} /><span className="hidden lg:inline capitalize">{v}</span></> }))}
            onChange={pickView}
            className="ml-auto"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-3 sm:gap-4">
        {grouped && leaders?.entries.map((e) => <div key={e.id} className="w-28 shrink-0">{compactCard(e, cards[e.id]!)}</div>)}
        <div className="min-w-40 flex-1 sm:max-w-md space-y-2 text-sm text-slate-600 dark:text-[#94a3b8]">
          {grouped && leaders && <div className="card-name text-lg leading-tight text-slate-900 dark:text-white">{leaders.entries.map((e) => cards[e.id]!.name).join(', ')}</div>}
          <div>
            <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{loadingDeck ? '–' : mainCount}/50</span> cards
          </div>
          {showPrices && prices && entries.length > 0 && (
            <div title="Yuyu-Tei price of the printing selected on each card (best guess unless you pick one)">
              <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{format(localDeckPrice)}</span>
              {unpriced > 0 && <span className="text-amber-700 dark:text-amber-300"> · {unpriced} without price</span>}
              <span className="block text-xs">Yuyu-Tei, {prices.updated}</span>
            </div>
          )}
          {grouped && mainGroups.length > 0 && (
            <div
              role="img"
              aria-label={`Cards by cost: ${curve.flatMap((n, cost) => (n ? [`${n} at ${cost === 10 ? '10 or more' : cost}`] : [])).join(', ')}`}
              className="flex gap-0.5 sm:gap-1 max-w-72 text-center text-xs leading-4 tabular-nums"
            >
              {curve.map((n, cost) => (
                <div key={cost} className={`min-w-0 ${cost === 10 ? 'flex-[1.6]' : 'flex-1'}`}>
                  <div className="h-14 flex flex-col justify-end">
                    {n > 0 && <>{n}<div className="rounded-sm bg-slate-400 dark:bg-slate-500" style={{ height: `${(n / Math.max(...curve)) * 40}px` }} /></>}
                  </div>
                  <div className="border-t border-slate-200 dark:border-[#2e303a]">{cost === 10 ? '10+' : cost}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {warnings.length > 0 && (
        <ul aria-label="Deck problems" className="text-sm text-amber-700 dark:text-amber-300">
          {warnings.map((w) => <li key={w}>⚠ {w}</li>)}
        </ul>
      )}

      {showPrices && prices && (
        <CurrencyPicker {...currency} />
      )}

      {message && (
        <Toast key={message.text}>
          {message.text}
          {message.undo?.after === entries && (
            <button type="button" className="min-h-11 px-2 font-bold underline" onClick={() => { setEntries(message.undo!.before); setMessage(null) }}>Undo</button>
          )}
        </Toast>
      )}

      {missing.length > 0 && (
        <div role="alert" className="text-sm text-amber-700 dark:text-amber-300">Not found: {missing.join(', ')}</div>
      )}

      {entries.length === 0 && (
        <EmptyState action={<button className={button} onClick={importFromClipboard}><Icon name="paste" />Import from Sim</button>}>
          Search above to add cards, or copy a list like <code>4xOP16-002</code> and import it.
        </EmptyState>
      )}

      {loadingDeck && <div className={compactGrid} role="status" aria-label="Loading deck">{entries.map((e) => <SkeletonCard key={e.id} />)}</div>}

      {grouped ? mainGroups.map((g) => (
        <section key={g.category} className="space-y-2">
          <h2 className={sectionTitle}>
            {g.category === 'Don' ? 'DON!!' : `${g.category}s`} <span className={`font-normal tabular-nums ${muted}`}>{g.count}</span>
          </h2>
          <div className={compactGrid}>{g.entries.map((e) => compactCard(e, cards[e.id]!))}</div>
        </section>
      )) : view === 'compact' ? (
        <div className={compactGrid}>{listed.map((e) => compactCard(e, cards[e.id]!))}</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {listed.map((e) => {
            const card = cards[e.id]!
            return (
              <div key={e.id} className="flex flex-col gap-1.5">
                <CardCard card={card} />
                <div className="flex gap-1.5">
                  {steps({ id: e.id, name: card.name }, e.count, 'flex-1')}
                  {card.has_parallel && (
                    <button className={`${button} w-11 sm:w-9 sm:min-h-8 px-0 py-0 shrink-0`} onClick={() => switchArt(e)} aria-label={`Switch art for ${card.name}`} title="Switch art"><Icon name="swap" className="rotate-90" /></button>
                  )}
                </div>
                {priceLabel(e)}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
