/** Pull a cost shortcut (7c, cost:7, 7cost) out of the search text. */
export function parseCostFromSearch(raw: string): { search: string; cost: number | null } {
  const patterns = [
    /\b(\d+)c\b/i,      // 7c, 12c
    /\bcost[:=]?(\d+)\b/i, // cost7, cost:7, cost=7
    /\b(\d+)cost\b/i,   // 7cost
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m) {
      const cost = parseInt(m[1], 10);
      const cleaned = raw.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
      return { search: cleaned, cost };
    }
  }
  return { search: raw, cost: null };
}

/**
 * Build an FTS MATCH query: every word becomes a quoted prefix term, so FTS
 * syntax chars like " ( ) in user input can't break MATCH. '' means no terms.
 */
export function buildFtsQuery(raw: string): string {
  return raw
    .split(/\s+/)
    .map((w) => w.replace(/["*]/g, ''))
    // A word with no letter/digit (e.g. "&") has no tokens, matches nothing and would sink the whole AND
    .filter((w) => /[\p{L}\p{N}]/u.test(w))
    .map((w) => `"${w}*"`)
    .join(' ');
}
