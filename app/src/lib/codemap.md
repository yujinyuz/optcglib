# lib/ — Shared Logic

Plain TypeScript used by components and the worker. Files that tests import (`queries.ts`, `search.ts`, `deck.ts`, `prices.ts`) use `.ts` import paths so `node --test` can load them.

## Files

| File | Exports | Used by |
|------|---------|---------|
| `queries.ts` | All SQL: `QueryBuilder`, `queryCards`, `getCardById`, `getCardVariants`, … (pure functions over a sql.js `Database`) | `workers/db.worker.ts`, `tests/queries.test.ts` |
| `search.ts` | `parseCostFromSearch` (7c, cost:7), `buildFtsQuery` (quoted prefix terms; drops punctuation-only words) | `queries.ts` |
| `deck.ts` | `parseDeckList`, `formatDeckList`, `exportDeckList`, `baseOf` (alt-art id → base id), `fitGrid` | `DeckPage`, `CardModal` |
| `prices.ts` | `usePrices` (fetches `/prices.json` once), `cheapestPrice`, `yen` | `DeckPage`, `PriceLinks` |
| `art.ts` | `getNextArt` (cycle base → _p1 → … → base) | `CardGrid`, `DeckPage` |
| `useCardData.ts` | Card + packs + variants + best image for the detail page and modal | `CardDetail`, `CardModal` |
| `imageCache.ts` | `cachedImageUrls` — card image URLs in the service-worker caches | `ImageCacheModal`, `DebugInfo` |
| `filters.ts` | `getActiveFilterCount` | `FilterFAB` and the filter badge |
| `spring.ts` | `prefersReducedMotion` | components that animate |

## Constraints

- Cached card images are opaque (the image proxy sends no CORS headers): their URLs can be listed, their sizes can't be read.
- `prefersReducedMotion` is read once per call, not live.
- Swipe between cards is a small touch-only handler in `CardModal` (mouse drags are text selection).
