import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCardById, queryCards } from '../db'
import { getNextArt } from '../lib/art'
import { useAppStore } from '../store'
import { baseOf, exportDeckList, formatDeckList, parseDeckList, type DeckEntry } from '../lib/deck'
import type { Card } from '../types'
import { getExternalImageUrl } from '../utils'
import CardCard from './CardCard'

const STORAGE_KEY = 'optcg-deck'

const button = 'px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#2e303a] hover:bg-slate-100 dark:hover:bg-[#1a1d2e] disabled:opacity-40'
const stepButton = 'w-8 h-8 rounded-lg text-lg leading-none font-bold bg-slate-100 dark:bg-[#25283a] hover:bg-slate-200 dark:hover:bg-[#2e303a] active:scale-95'

/** Deck builder: search to add cards, -/+ to adjust, share via URL (?list=...) or import from clipboard. */
export default function DeckPage() {
  const [params, setParams] = useSearchParams()
  const [entries, setEntries] = useState<DeckEntry[]>(
    () => parseDeckList(params.get('list') ?? localStorage.getItem(STORAGE_KEY) ?? '').entries,
  )
  const preferredLanguage = useAppStore((state) => state.preferredLanguage)
  const showImages = useAppStore((s) => s.loadExternalImages && (!s.isSlowConnection || s.slowConnectionOverride))
  const [cards, setCards] = useState<Record<string, Card | null>>({})
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Card[]>([])
  const [message, setMessage] = useState('')

  const text = formatDeckList(entries)
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  const missing = entries.filter((e) => cards[e.id] === null).map((e) => e.id)

  // Keep the URL shareable and remember the last deck on this device
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, text)
    setParams(text ? { list: text } : {}, { replace: true })
  }, [text, setParams])

  // Fetch only ids we haven't looked up yet
  useEffect(() => {
    const ids = entries.map((e) => e.id).filter((id) => !(id in cards))
    if (!ids.length) return
    let cancelled = false
    Promise.all(ids.map((id) => getCardById(id, preferredLanguage).then((c) => [id, c] as const)))
      .then((pairs) => { if (!cancelled) setCards((prev) => ({ ...prev, ...Object.fromEntries(pairs) })) })
    return () => { cancelled = true }
  }, [entries, cards, preferredLanguage])

  useEffect(() => {
    if (!query.trim()) return
    let cancelled = false
    const timer = setTimeout(() => {
      queryCards({ search: query, hideVariants: true, limit: 20, offset: 0, preferredLanguage })
        .then((r) => { if (!cancelled) setResults(r.cards) })
    }, 200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query, preferredLanguage])

  const flash = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 2500)
  }

  const change = (card: Pick<Card, 'id'> & Partial<Card>, delta: number) => {
    const id = card.id.toUpperCase()
    if ('name' in card) setCards((prev) => ({ ...prev, [id]: card as Card }))
    setEntries((prev) => {
      // Match on base id so adding from search bumps the entry even when it shows an alt art
      const found = prev.some((e) => baseOf(e.id) === baseOf(id))
      const next = found ? prev.map((e) => (baseOf(e.id) === baseOf(id) ? { ...e, count: e.count + delta } : e)) : [...prev, { id, count: delta }]
      return next.filter((e) => e.count > 0)
    })
  }

  const switchArt = async (entry: DeckEntry) => {
    const next = await getNextArt(cards[entry.id]!, preferredLanguage)
    if (!next) return
    const id = next.id.toUpperCase()
    setCards((prev) => ({ ...prev, [id]: next }))
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, id } : e)))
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
    setEntries(parsed.entries)
    flash(parsed.invalid.length ? `Imported, skipped: ${parsed.invalid.join(', ')}` : `Imported ${parsed.entries.length} cards`)
  }

  const copy = async (what: 'link' | 'list') => {
    await navigator.clipboard.writeText(what === 'link' ? window.location.href : exportDeckList(entries))
    flash(what === 'link' ? 'Share link copied' : 'Deck list copied')
  }

  const countOf = (id: string) => entries.find((e) => baseOf(e.id) === baseOf(id.toUpperCase()))?.count ?? 0

  return (
    <div className="px-4 sm:px-6 py-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={button} onClick={importFromClipboard}>Import from clipboard</button>
        <button className={button} disabled={!entries.length} onClick={() => copy('link')}>Copy share link</button>
        <button className={button} disabled={!entries.length} onClick={() => copy('list')}>Copy list</button>
        <button className={button} disabled={!entries.length} onClick={() => { if (window.confirm('Clear this deck?')) setEntries([]) }}>Clear</button>
        <span className="text-sm text-slate-600 dark:text-[#94a3b8]">
          <span className="font-medium text-slate-900 dark:text-white">{total}</span> cards
        </span>
        <span role="status" className="text-sm text-emerald-600 dark:text-emerald-400">{message}</span>
      </div>

      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search cards to add (name, effect, OP16-002)…"
          aria-label="Search cards to add"
          className="w-full text-sm rounded-lg px-3 py-2 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]"
        />
        {query.trim() && results.length > 0 && (
          <ul className="mt-1 max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e] divide-y divide-slate-100 dark:divide-[#25283a]">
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

      {missing.length > 0 && (
        <div role="alert" className="text-sm text-amber-700 dark:text-amber-300">Not found: {missing.join(', ')}</div>
      )}

      {entries.length === 0 && (
        <div className="mt-12 text-center text-sm text-slate-500 dark:text-[#64748b]">
          Search above to add cards, or import a list like <code>4xOP16-002</code> from your clipboard.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {entries.map((e) => cards[e.id] && (
          <div key={e.id} className="flex flex-col gap-1.5">
            <CardCard card={cards[e.id]!} />
            <div className="flex items-center justify-center gap-3">
              <button className={stepButton} onClick={() => change(e, -1)} aria-label={`Remove one ${cards[e.id]!.name}`}>−</button>
              <span className="w-6 text-center font-bold tabular-nums" aria-label="Copies">{e.count}</span>
              <button className={stepButton} onClick={() => change(e, 1)} aria-label={`Add one ${cards[e.id]!.name}`}>+</button>
              {cards[e.id]!.has_parallel && (
                <button className={`${stepButton} text-sm`} onClick={() => switchArt(e)} aria-label={`Switch art for ${cards[e.id]!.name}`} title="Switch art">⇄</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
