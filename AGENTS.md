# OPTCG Lib — Agent Instructions

## What this is

Offline-first One Piece TCG card database browser. Vite + React 19 + TypeScript + Tailwind CSS v4 + Zustand. SQLite (sql.js WASM) runs in a Web Worker. Data sourced from a local clone of `buhbbl/punk-records`.

## Directory layout

```
/
  schema.sql          — SQLite schema
  seed.py             — populate DB from vendor/punk-records JSON
  pack_sort_order.txt — pack display order (newest first)
  optcg.db            — generated SQLite DB (root copy)
  vendor/             — punk-records clone (NOT tracked)
  app/
    package.json      — npm scripts, dependencies
    src/
      workers/db.worker.ts  — Web Worker: loads the DB, routes messages
      lib/queries.ts        — ALL SQL (QueryBuilder); pure functions, tested in Node
      db.ts                — async client wrapper; talks to worker
      store.ts             — Zustand store; search() is async; filters sync to URL
      types.ts             — Card, Pack, filters, constants
      utils.ts             — HTML entity decode, keyword highlighting
      components/          — React components
    public/
      optcg.db.bin      — gzipped DB served to browser (built from root; ignored by git)
      sql-wasm-browser.wasm  — sql.js binary (auto-copied by build)
```

## Commands

| Task | Command | Notes |
|------|---------|-------|
| Build | `cd app && npm run build` | `tsc -b && vite build`. Must run from `app/`. |
| Dev server | `cd app && npm run dev` | Vite dev server |
| Re-seed DB | `python3 seed.py --clean` | Creates `optcg.db` at root. English is the primary source; English-Asia fills gaps, Japanese adds translations and images. |
| Compress DB for app | `cd app && npm run db` | Gzips root `optcg.db` into `app/public/optcg.db.bin`; `dev` and `build` run it first. Do not commit it. |
| Update prices | `python3 scrape_prices.py [--sets op16]` | Pages through Yuyu-tei's search (600 listings a page, 3s apart, under a minute) into `app/public/prices.json` (committed). A price point is appended only when it changed, and `updated` moves only on a complete scrape of all sets. The app's `/prices` page searches every listing (the home page's `queryCards` search, plus rarity and "parallel") and lists the changes per scrape date (`?find=`, `?date=`, `?show=up\|down`, `?sort=`, `?price=`; options in `lib/prices.ts`). Starred listings are kept in localStorage `optcg-watchlist`; the currency setting is shared with the deck page (`lib/useCurrency.ts`). `just prices [op16]` also commits the file if it changed. Run locally: Yuyu-tei blocks GitHub runners, so `update-prices.yml` is manual only. |
| Lint | `cd app && npm run lint` | ESLint only. |
| Test | `cd app && npm test` / `python3 -m unittest discover tests` | `node --test` (no deps): search parsing, deck, prices, and `tests/queries.test.ts` runs the real SQL against root `optcg.db`. unittest for `seed.py` and `scrape_prices.py`. |

**Shortcut**: The user has an `rtk` alias that runs commands from the `app/` directory. Use `rtk npm run build` from root.

**Commits**: Use `caveman-commit` skill for terse, conventional commits.

## Database architecture

### Seeding (`seed.py`)

- **Primary source**: `english` (first in `DEFAULT_LANGUAGES`). Every card gets a `cards` row + junction rows + images + pack memberships.
- **`english-asia`**: adds cards English lacks (with junction rows, images, packs) and patches `<br>` line breaks into existing effects. Otherwise ignored.
- **`japanese`**: stores `card_translations` (name, effect, trigger, types) for every card, plus Japanese images and pack memberships. Cards only Japanese has (e.g. P-120 promos) get their own `cards` row, with Japanese name and types.
- Result: ~3,000 unique cards (~5,600 rows incl. alt arts), ~10,800 pack memberships and image rows.
- Deduplication happens at **seed time**, not query time.

### Pack sort order (`pack_sort_order.txt`)

- One prefix per line, **newest first** (e.g. OP-17 before OP-16)
- `seed.py` reads this file to determine pack display order in the UI
- When upstream adds new packs (e.g. OP17), `seed_packs()` auto-appends them to the top of the file
- Duplicate detection prevents re-adding existing packs
- Manual edits are safe — just keep newest at top

### Schema

- `cards` — one row per unique card ID. JSON columns `colors_json`, `attributes_json`, `types_json`. **No `pack_id`, `language`, `img_url` columns.**
- `card_packs` — which packs (and from which language source) contain each card.
- `card_images` — image URLs per language variant (english-asia, english, japanese).
- `cards_fts` — FTS4 virtual table for text search.
- Junction tables (`card_colors`, `card_attributes`, `card_types`) use `(card_id, value)` PK — data is identical across languages.

### Web Worker (`src/workers/db.worker.ts`) and queries (`src/lib/queries.ts`)

**All SQLite operations run in a Web Worker.** The page renders before the database is ready; requests sent early wait for it. `db.ts` is a thin async wrapper that sends messages via `postMessage`. Never import `sql.js` directly into a React component — always go through `db.ts`.

The SQL lives in `lib/queries.ts` (imported by the worker, and by tests) and uses a **QueryBuilder** class. New queries should use the builder pattern:

```ts
const q = new QueryBuilder();
q.where('c.category IN (?)', 'Leader');
q.join('_search_ids _s ON c.id = _s.id');
const { sql, params } = q.select('c.id, c.name', 'cards c', 50, 0);
```

### Search implementation

Search uses a **CTE** that combines FTS text matching + partial ID matching:

```sql
WITH _search_ids AS (
  SELECT card_id as id FROM cards_fts WHERE search_text MATCH 'Luffy*'
  UNION
  SELECT id FROM cards WHERE id LIKE '%Luffy%'
)
SELECT ... FROM cards c JOIN _search_ids _s ON c.id = _s.id
```

**Never** put `MATCH` inside an `OR` with a regular table column — SQLite FTS virtual tables don't handle that correctly.

Each card's display image is picked from `card_images` in `IMAGE_LANGUAGE_ORDER` (`types.ts`) for the chosen image language. The UI's own picks (`getLanguagePriority`) read the same constant, so offline-cached images match.

User text in `LIKE` patterns is escaped (`ESCAPE '\\'`), so `%` and `_` are literal.

### Japanese translations

- `card_translations` stores `name`, `effect`, `trigger_text`, `types_json` per base card and language (`types_json` is plain UTF-8, not `\u` escapes)
- Queries use `COALESCE(t.name, c.name)` etc. with a LEFT JOIN when `preferredLanguage='japanese'`; scoped search (name/effect/trigger/type) does the same
- FTS: each card's `search_text` also holds its translations' text and types. Japanese has no spaces, so words with Japanese letters are matched with `LIKE` on `search_text`, not `MATCH` (`splitJapanese` in `lib/search.ts`)
- Image order: `IMAGE_LANGUAGE_ORDER` in `types.ts`

### PWA constraints

- DB size: ~11.5MB, shipped gzipped (~2.7MB) as `optcg.db.bin`; the worker unpacks it with `DecompressionStream`
- Any byte change to the DB makes every user download it again, so `update-db.yml` commits it only when its contents changed
- Workbox `maximumFileSizeToCacheInBytes` is 32MB — the DB must stay under it to be cached offline

## Filter state architecture

**Filters are URL-synced.** The store reads initial filters from `URLSearchParams` on init, and writes back via `history.replaceState` on every change. An open card modal shows `/c/<id>` instead (plus `?lang=japanese` for Japanese art: the same id can be a different art in each language), without telling the router (`lib/backClose.ts`), so the page underneath stays mounted.

| URL param | Maps to |
|-----------|---------|
| `?q=Luffy` | `filters.search` |
| `?colors=Red,Blue` | `filters.colors` |
| `?categories=Leader` | `filters.categories` |
| `?rarities=Rare` | `filters.rarities` |
| `?attributes=Strike` | `filters.attributes` |
| `?set=OP01` | `filters.setPrefix` |
| `?costMin=1&costMax=5` | cost range (never matches leaders: their `cost` is life) |
| `?powerMin=1000&powerMax=5000` | power range |
| `?blocks=1,2` | `filters.blocks` |

## TypeScript gotchas

`tsconfig.app.json` enables strict dead-code checks:
- `noUnusedLocals: true` — unused locals fail build
- `noUnusedParameters: true` — unused params fail build

Always clean up unused imports and variables.

## UI/UX constraints

- **Shared look**: buttons, fields, pills, menus and text colors are class strings in `src/lib/ui.ts`; `Icon`, `SearchField`, `Segmented`, `Switch`, `Stepper`, `Menu`, `Modal`, `Toast`, `EmptyState` and `Loading` are in `src/components/ui.tsx`. Use these before styling a control by hand. Toasts render into `#toasts` in `index.html`.
- **Card display order**: Category → Name → Type (tile and detail view)
- **Mobile scroll**: Use `min-h-screen`; `dvh` units break DevTools mobile emulation
- **iOS Safari**: Inputs zoom on font-size < 16px — use `text-base` on mobile, `text-sm` at `sm:` breakpoint
- **Sidebar**: Filter interactions (pills, ranges, sets, blocks, clear-all) dispatch `optcg-close-sidebar` event; search input does not

## Data source

`vendor/punk-records/` must be a local clone of `https://github.com/buhbbl/punk-records`. It is `.gitignore`d. To update data:

```bash
cd vendor/punk-records && git pull && cd ../..
python3 seed.py --clean
cd app && npm run db
```

When upstream adds new packs (e.g. OP17), they are automatically added to `pack_sort_order.txt` at the top (newest first).

## Adding new features

- **New DB queries** → function in `lib/queries.ts` (QueryBuilder), handler in `db.worker.ts`, wrapper in `db.ts`, a case in `tests/queries.test.ts`
- **New filter fields** → add to `types.ts` `CardFilters`, update `queryCards()` in `lib/queries.ts`, update URL sync in `store.ts`, update `FilterBar.tsx`
- **New components** → place in `src/components/`. Keep Tailwind v4 utility classes.
- **Images** → Card tiles attempt to load `card.img_url` (English-Asia default) with `<img crossorigin="anonymous">`. On error, fall back to text layout. Detail page shows per-variant external links.

## Dark mode

Toggle via `document.documentElement.classList.toggle('dark')`. Tailwind `dark:` variants are active. Theme persisted in `localStorage` key `optcg-theme`.
