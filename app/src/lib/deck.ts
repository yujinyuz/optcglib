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
