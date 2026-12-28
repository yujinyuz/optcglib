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

/** Japanese has no spaces, so the FTS index misses words inside a sentence; those words need a contains-match instead. */
export function splitJapanese(raw: string): { japanese: string[]; rest: string } {
  const words = raw.split(/\s+/);
  const isJapanese = (w: string) => /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u.test(w);
  return { japanese: words.filter(isJapanese), rest: words.filter((w) => !isJapanese(w)).join(' ') };
}

/** Shown as "Try ..." in the search boxes. tests/queries.test.ts checks that each one finds cards. */
export const SEARCH_EXAMPLES = ['9c luffy green', '5c zoro', '4c nami', 'shanks rush', '7c law', 'sanji blue', '10c kaido', 'ace red', '3c robin', 'yamato yellow', '2c chopper', 'blocker purple'];
