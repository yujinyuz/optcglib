import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';
import {
  queryCards, querySets, queryBlocks, getStats, getCardById, getCardPacks, getCardVariants,
  queryImageUrlsBySets, queryAllSetImageUrls,
} from '../lib/queries.ts';
import type { QueryCardsFilters } from '../lib/queries.ts';

export type { QueryCardsFilters };

let db: Database | null = null;

/* ── Worker message handler ───────────────────────────────────── */

self.onmessage = async (e: MessageEvent<{ type: string; id: string; payload?: unknown }>) => {
  const { type, id, payload } = e.data;

  try {
    // Special case: init doesn't need db guard and sets the db
    if (type === 'init') {
      const SQL = await initSqlJs({ locateFile: (file: string) => `/${file}` });
      const response = await fetch('/optcg.db');
      const bytes = new Uint8Array(await response.arrayBuffer());
      // A missing file comes back as the SPA's index.html with HTTP 200, so check the SQLite header too
      if (!response.ok || new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') {
        throw new Error(`Could not load the card database (HTTP ${response.status})`);
      }
      db = new SQL.Database(bytes);

      self.postMessage({ type: 'init-done', id });
      return;
    }

    // All other types require initialized DB
    if (!db) throw new Error('DB not initialized');

    const handlers: Record<string, (payload: unknown) => unknown> = {
      queryCards: (p) => queryCards(db!, p as QueryCardsFilters),
      querySets: () => querySets(db!),
      queryBlocks: () => queryBlocks(db!),
      getCardById: (p) => {
        const { id: cardId, preferredLanguage, imageLanguage } = p as { id: string; preferredLanguage?: 'english' | 'japanese'; imageLanguage?: 'english' | 'japanese' };
        return getCardById(db!, cardId, preferredLanguage, imageLanguage);
      },
      getCardPacks: (p) => {
        const { cardId } = p as { cardId: string };
        return getCardPacks(db!, cardId);
      },
      getCardVariants: (p) => {
        const { cardId, preferredLanguage } = p as { cardId: string; preferredLanguage?: 'english' | 'japanese' };
        return getCardVariants(db!, cardId, preferredLanguage);
      },
      getStats: () => getStats(db!),
      queryImageUrlsBySets: (p) => {
        const { sets, imageLanguage } = p as { sets: string[]; imageLanguage?: 'english' | 'japanese' };
        return queryImageUrlsBySets(db!, sets, imageLanguage);
      },
      queryAllSetImageUrls: (p) => queryAllSetImageUrls(db!, (p as { imageLanguage?: 'english' | 'japanese' } | undefined)?.imageLanguage),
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