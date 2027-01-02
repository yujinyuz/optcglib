import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';
import {
  queryCards, querySets, queryBlocks, getStats, getCardById, getCardPacks, getCardVariants,
  queryImageUrlsBySets, queryAllSetImageUrls,
} from '../lib/queries.ts';
import type { QueryCardsFilters } from '../lib/queries.ts';

export type { QueryCardsFilters };

async function load(): Promise<Database> {
  const [SQL, response] = await Promise.all([
    initSqlJs({ locateFile: (file: string) => `/${file}` }),
    // Gzipped, but not named .gz: some servers and Android's asset packer unpack .gz files themselves
    fetch('/optcg.db.bin'),
  ]);
  const file = await response.blob();
  const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  // A missing file comes back as the SPA's index.html with HTTP 200, so check the gzip header too
  if (!response.ok || magic[0] !== 0x1f || magic[1] !== 0x8b) {
    throw new Error(`Could not load the card database (HTTP ${response.status})`);
  }
  const unzipped = file.stream().pipeThrough(new DecompressionStream('gzip'));
  return new SQL.Database(new Uint8Array(await new Response(unzipped).arrayBuffer()));
}

// The page is usable while this loads, so a request can come before the database is ready: it waits
let loading: Promise<Database> | null = null;

/* ── Worker message handler ───────────────────────────────────── */

self.onmessage = async (e: MessageEvent<{ type: string; id: string; payload?: unknown }>) => {
  const { type, id, payload } = e.data;

  try {
    const db = await (loading ??= load());
    if (type === 'init') {
      self.postMessage({ type: 'init-done', id });
      return;
    }

    const handlers: Record<string, (payload: unknown) => unknown> = {
      queryCards: (p) => queryCards(db, p as QueryCardsFilters),
      querySets: () => querySets(db),
      queryBlocks: () => queryBlocks(db),
      getCardById: (p) => {
        const { id: cardId, preferredLanguage, imageLanguage } = p as { id: string; preferredLanguage?: 'english' | 'japanese'; imageLanguage?: 'english' | 'japanese' };
        return getCardById(db, cardId, preferredLanguage, imageLanguage);
      },
      getCardPacks: (p) => {
        const { cardId } = p as { cardId: string };
        return getCardPacks(db, cardId);
      },
      getCardVariants: (p) => {
        const { cardId, preferredLanguage } = p as { cardId: string; preferredLanguage?: 'english' | 'japanese' };
        return getCardVariants(db, cardId, preferredLanguage);
      },
      getStats: () => getStats(db),
      queryImageUrlsBySets: (p) => {
        const { sets, imageLanguage } = p as { sets: string[]; imageLanguage?: 'english' | 'japanese' };
        return queryImageUrlsBySets(db, sets, imageLanguage);
      },
      queryAllSetImageUrls: (p) => queryAllSetImageUrls(db, (p as { imageLanguage?: 'english' | 'japanese' } | undefined)?.imageLanguage),
    };

    const handler = handlers[type];
    if (!handler) {
      self.postMessage({ type: 'error', id, error: `Unknown message type: ${type}` });
      return;
    }

    const result = handler(payload);
    self.postMessage({ type: 'result', id, data: result });
  } catch (err) {
    self.postMessage({ type: 'error', id, error: String(err) });
  }
};