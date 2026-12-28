import type { Card } from './types';
import type { QueryCardsFilters } from './workers/db.worker';

export type { QueryCardsFilters };

type WorkerResponse = {
  type: 'init-done' | 'result' | 'error';
  id: string;
  data?: unknown;
  error?: string;
};

let worker: Worker | null = null;
const pendingRequests = new Map<string, { resolve: (value: unknown) => void; reject: (reason: unknown) => void }>();
let requestId = 0;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./workers/db.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const { type, id, data, error } = e.data;
    const pending = pendingRequests.get(id);
    if (!pending) return;
    pendingRequests.delete(id);

    if (type === 'error' || error) {
      pending.reject(new Error(error || 'Unknown worker error'));
    } else {
      pending.resolve(data);
    }
  };
  // The worker script itself failed to load, so no request will ever be answered
  worker.onerror = () => {
    for (const { reject } of pendingRequests.values()) reject(new Error('Could not start the card database. Check your connection, then reload the page.'));
    pendingRequests.clear();
  };
  return worker;
}

function sendRequest<T>(type: string, payload?: unknown): Promise<T> {
  const id = String(++requestId);
  const w = getWorker();
  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve: resolve as (value: unknown) => void, reject });
    w.postMessage({ type, id, payload });
  });
}

export function initDB(): Promise<void> {
  return sendRequest<void>('init');
}

export function queryCards(filters: QueryCardsFilters): Promise<{ cards: Card[]; total: number }> {
  return sendRequest<{ cards: Card[]; total: number }>('queryCards', filters);
}

export function querySets(): Promise<string[]> {
  return sendRequest<string[]>('querySets');
}

export function queryBlocks(): Promise<number[]> {
  return sendRequest<number[]>('queryBlocks');
}

export function getCardById(id: string, preferredLanguage?: 'english' | 'japanese', imageLanguage?: 'english' | 'japanese'): Promise<Card | null> {
  return sendRequest<Card | null>('getCardById', { id, preferredLanguage, imageLanguage });
}

export function getCardPacks(cardId: string): Promise<{ packId: string; label: string; rawTitle: string }[]> {
  return sendRequest<{ packId: string; label: string; rawTitle: string }[]>('getCardPacks', { cardId });
}

export function getCardVariants(cardId: string, preferredLanguage?: 'english' | 'japanese'): Promise<{ variants: { card: Card; images: { language: string; imgUrl: string | null }[]; packs: { title: string; language: string }[] }[] }> {
  return sendRequest<{ variants: { card: Card; images: { language: string; imgUrl: string | null }[]; packs: { title: string; language: string }[] }[] }>('getCardVariants', { cardId, preferredLanguage });
}

export function getStats(): Promise<{ totalCards: number }> {
  return sendRequest<{ totalCards: number }>('getStats');
}

export function queryImageUrlsBySets(sets: string[], imageLanguage?: 'english' | 'japanese'): Promise<string[]> {
  return sendRequest<string[]>('queryImageUrlsBySets', { sets, imageLanguage });
}

export function queryAllSetImageUrls(imageLanguage?: 'english' | 'japanese'): Promise<Record<string, string[]>> {
  return sendRequest<Record<string, string[]>>('queryAllSetImageUrls', { imageLanguage });
}