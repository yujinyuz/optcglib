import { ALL_CATEGORIES, type Card } from '../types.ts'

export interface DeckEntry {
  count: number
  id: string
  /** Manually picked Yuyu-tei listing, e.g. eb01/10010 */
  cid?: string
}

/** Parse a deck list like "1xOP14-001\n4xOP16-002_P1@op16/10010" (@ = picked price listing, optional). Repeated ids are merged; bad lines are returned in `invalid`. */
export function parseDeckList(text: string): { entries: DeckEntry[]; invalid: string[] } {
  const byId = new Map<string, DeckEntry>()
  const invalid: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^(\d+)\s*x\s*([A-Z0-9]+-[A-Z0-9_]+)(?:@(\S+))?$/i)
    if (!m || Number(m[1]) < 1) {
      invalid.push(line)
      continue
    }
    const id = m[2].toUpperCase()
    const entry = byId.get(id)
    if (entry) {
      entry.count += Number(m[1])
      if (m[3] && !entry.cid) entry.cid = m[3]
    } else byId.set(id, { count: Number(m[1]), id, ...(m[3] && { cid: m[3] }) })
  }
  return { entries: [...byId.values()], invalid }
}

/** Inverse of parseDeckList: "1xOP14-001\n4xOP16-002". */
export function formatDeckList(entries: DeckEntry[]): string {
  return entries.map((e) => `${e.count}x${e.id}${e.cid ? `@${e.cid}` : ''}`).join('\n')
}

/** Variant ids are the base id plus a suffix: OP16-002_P1 -> OP16-002. */
export function baseOf(id: string): string {
  return id.split('_')[0]
}

/** Plain list for other sites: alt-art ids become base ids, merging repeats. */
export function exportDeckList(entries: DeckEntry[]): string {
  return formatDeckList(parseDeckList(entries.map((e) => `${e.count}x${baseOf(e.id)}`).join('\n')).entries)
}

/** Columns and card width (px) that fit `n` cards of ratio 5:7 into a w×h box, as large as possible. `label` is extra height per row under each card. */
export function fitGrid(n: number, w: number, h: number, gap: number, label = 0): { cols: number; size: number } {
  let best = { cols: 1, size: 0 }
  for (let cols = 1; cols <= Math.max(n, 1); cols++) {
    const rows = Math.ceil(n / cols)
    const size = Math.floor(Math.min((w - gap * (cols - 1)) / cols, ((h - gap * (rows - 1)) / rows - label) * 5 / 7))
    if (size > best.size) best = { cols, size }
  }
  return best
}

/** Add `delta` copies to the row with this art. A card added from search has no row of its own when the deck holds an alt art, so that row counts. */
export function changeCount(entries: DeckEntry[], id: string, delta: number): DeckEntry[] {
  const row = entries.find((e) => e.id === id) ?? entries.find((e) => baseOf(e.id) === baseOf(id))
  if (!row) return [...entries, { id, count: delta }]
  return entries.map((e) => (e === row ? { ...e, count: e.count + delta } : e)).filter((e) => e.count > 0)
}

/** Change arts (old id -> new art). Replaces the picked listing with the new art's, if any, and merges rows that end up with the same art. */
export function swapArts(entries: DeckEntry[], swaps: Map<string, Omit<DeckEntry, 'count'>>): DeckEntry[] {
  const next = entries.map((e) => (swaps.has(e.id) ? { count: e.count, ...swaps.get(e.id)! } : e))
  return parseDeckList(formatDeckList(next)).entries
}

/** Which deck the page starts on. `linked` is the list in the URL; name null means it is not one of the saved decks. */
export function openDeck(decks: Map<string, string>, active: string | null, linked: string | null): { name: string | null; text: string } {
  const normalize = (list: string) => formatDeckList(parseDeckList(list).entries)
  const current = active !== null && decks.has(active) ? active : [...decks.keys()][0]
  const saved = normalize(decks.get(current) ?? '')
  if (linked === null) return { name: current, text: saved }
  const text = normalize(linked)
  if (text === saved) return { name: current, text }
  // Another tab may have changed the active deck, so look for this list in the others
  const match = [...decks].find(([, list]) => normalize(list) === text)
  if (match) return { name: match[0], text }
  return { name: saved ? null : current, text }
}

type RuleCard = Pick<Card, 'name' | 'category' | 'cost' | 'colors' | 'effect'>
type RuleCards = Record<string, RuleCard | null | undefined>

/** The deck split by category (leader first), each sorted by cost. Rows whose card isn't loaded are left out. */
export function groupDeck(entries: DeckEntry[], cards: RuleCards): { category: string; count: number; entries: DeckEntry[] }[] {
  return ALL_CATEGORIES.map((category) => {
    const rows = entries.filter((e) => cards[e.id]?.category === category)
      .sort((a, b) => (cards[a.id]!.cost ?? 0) - (cards[b.id]!.cost ?? 0) || a.id.localeCompare(b.id))
    return { category, count: rows.reduce((sum, e) => sum + e.count, 0), entries: rows }
  }).filter((g) => g.entries.length > 0)
}

// The effect comes in the chosen language
const anyNumber = (card?: RuleCard | null) => /any number of this card in your deck|デッキに何枚でも入れ/.test(card?.effect ?? '')

/** What breaks the basic deck rules: one leader, 50 cards, 4 copies, leader's colors. shortcut: ignores limits printed on leaders (e.g. OP12-001) and the banned list, add when players ask. */
export function deckWarnings(entries: DeckEntry[], cards: RuleCards): string[] {
  const leaders = entries.filter((e) => cards[e.id]?.category === 'Leader')
  const main = entries.filter((e) => !leaders.includes(e))
  const count = (rows: DeckEntry[]) => rows.reduce((sum, e) => sum + e.count, 0)
  const warnings: string[] = []
  if (!leaders.length) warnings.push('No leader')
  if (count(leaders) > 1) warnings.push(`${count(leaders)} leaders (max 1)`)
  if (count(main) > 50) warnings.push(`${count(main) - 50} over the 50-card limit`)
  for (const base of new Set(main.map((e) => baseOf(e.id)))) {
    const rows = main.filter((e) => baseOf(e.id) === base) // every art counts toward the same limit
    if (count(rows) > 4 && !anyNumber(cards[rows[0].id])) warnings.push(`${count(rows)} copies of ${cards[rows[0].id]?.name ?? base} (max 4)`)
  }
  const colors = leaders.flatMap((e) => cards[e.id]!.colors)
  const offColor = new Set(main.filter((e) => cards[e.id] && !cards[e.id]!.colors.some((c) => colors.includes(c))).map((e) => cards[e.id]!.name))
  if (leaders.length && offColor.size) warnings.push(`Not in the leader's colors: ${[...offColor].join(', ')}`)
  return warnings
}

/** Copies of a card in the deck, whatever the art. */
export function countCopies(entries: DeckEntry[], id: string): number {
  const base = baseOf(id.toUpperCase())
  return entries.filter((e) => baseOf(e.id) === base).reduce((sum, e) => sum + e.count, 0)
}

const LEGACY_KEY = 'optcg-deck' // the single deck saved before decks had names
const DECKS_KEY = 'optcg-decks'
export const ACTIVE_KEY = 'optcg-deck-active'
export const DEFAULT_NAME = 'My deck'

export const loadDecks = (): Map<string, string> => {
  try {
    const decks = new Map<string, string>(JSON.parse(localStorage.getItem(DECKS_KEY) ?? '[]'))
    if (decks.size) return decks
  } catch { /* unreadable: start over from the old deck */ }
  return new Map([[DEFAULT_NAME, localStorage.getItem(LEGACY_KEY) ?? '']])
}
export const storeDecks = (decks: Map<string, string>) => localStorage.setItem(DECKS_KEY, JSON.stringify([...decks]))

/** The saved deck the deck page would open. */
export function savedDeck(): { name: string; entries: DeckEntry[] } {
  const { name, text } = openDeck(loadDecks(), localStorage.getItem(ACTIVE_KEY), null)
  return { name: name!, entries: parseDeckList(text).entries }
}

/** Add `delta` copies to that deck. Re-reads it first: another tab may have changed it. */
export function changeSavedDeck(id: string, delta: number): { name: string; entries: DeckEntry[] } {
  const { name, entries } = savedDeck()
  const next = changeCount(entries, id.toUpperCase(), delta)
  storeDecks(loadDecks().set(name, formatDeckList(next)))
  return { name, entries: next }
}
