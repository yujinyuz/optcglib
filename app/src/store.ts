import { create } from 'zustand';
import { initDB, queryCards, querySets, queryBlocks } from './db';
import type { QueryCardsFilters } from './db';
import type { Card, CardFilters, SearchScope } from './types';
import type { DeckEntry } from './lib/deck';
import { DEFAULT_FILTERS } from './types';

type Theme = 'light' | 'dark';
type PreferredLanguage = 'english' | 'japanese';

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const stored = localStorage.getItem('optcg-theme') as Theme | null;
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialLanguage(): PreferredLanguage {
  if (typeof window === 'undefined') return 'english';
  const stored = localStorage.getItem('optcg-language') as PreferredLanguage | null;
  if (stored === 'english' || stored === 'japanese') return stored;
  return 'english';
}

/* ── URL sync helpers ─────────────────────────────────────────── */

let searchUrlSyncTimer: ReturnType<typeof setTimeout> | null = null;


function filtersToParams(filters: CardFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.search) p.set('q', filters.search);
  if (filters.searchScopes.length) p.set('scope', filters.searchScopes.join(','));
  if (filters.colors.length) p.set('colors', filters.colors.join(','));
  if (filters.categories.length) p.set('categories', filters.categories.join(','));
  if (filters.rarities.length) p.set('rarities', filters.rarities.join(','));
  if (filters.attributes.length) p.set('attributes', filters.attributes.join(','));
  if (filters.sets.length) p.set('set', filters.sets.join(','));
  if (filters.costMin != null) p.set('costMin', String(filters.costMin));
  if (filters.costMax != null) p.set('costMax', String(filters.costMax));
  if (filters.powerMin != null) p.set('powerMin', String(filters.powerMin));
  if (filters.powerMax != null) p.set('powerMax', String(filters.powerMax));
  if (filters.counterMin != null) p.set('counterMin', String(filters.counterMin));
  if (filters.counterMax != null) p.set('counterMax', String(filters.counterMax));
  if (filters.blockMin != null) p.set('blockMin', String(filters.blockMin));
  if (filters.blockMax != null) p.set('blockMax', String(filters.blockMax));
  return p;
}

function safeNum(val: string | null): number | undefined {
  if (!val) return undefined;
  const n = Number(val);
  return Number.isNaN(n) ? undefined : n;
}

function paramsToFilters(params: URLSearchParams): Partial<CardFilters> {
  const f: Partial<CardFilters> = {};
  if (params.has('q')) f.search = params.get('q')!;
  const scopes = params.get('scope');
  if (scopes) {
    const valid = scopes.split(',').filter((s) => s === 'name' || s === 'effect' || s === 'trigger' || s === 'type') as SearchScope[];
    if (valid.length) f.searchScopes = valid;
  }
  if (params.has('colors')) f.colors = params.get('colors')!.split(',');
  if (params.has('categories')) f.categories = params.get('categories')!.split(',') as CardFilters['categories'];
  if (params.has('rarities')) f.rarities = params.get('rarities')!.split(',') as CardFilters['rarities'];
  if (params.has('attributes')) f.attributes = params.get('attributes')!.split(',') as CardFilters['attributes'];
  if (params.has('set')) f.sets = params.get('set')!.split(',');
  if (params.has('costMin')) f.costMin = safeNum(params.get('costMin'));
  if (params.has('costMax')) f.costMax = safeNum(params.get('costMax'));
  if (params.has('powerMin')) f.powerMin = safeNum(params.get('powerMin'));
  if (params.has('powerMax')) f.powerMax = safeNum(params.get('powerMax'));
  if (params.has('counterMin')) f.counterMin = safeNum(params.get('counterMin'));
  if (params.has('counterMax')) f.counterMax = safeNum(params.get('counterMax'));
  if (params.has('blockMin')) f.blockMin = safeNum(params.get('blockMin'));
  if (params.has('blockMax')) f.blockMax = safeNum(params.get('blockMax'));
  return f;
}

function readUrlFilters(): CardFilters {
  if (typeof window === 'undefined') return { ...DEFAULT_FILTERS };
  return { ...DEFAULT_FILTERS, ...paramsToFilters(new URLSearchParams(window.location.search)) };
}

function writeUrlFilters(filters: CardFilters) {
  if (typeof window === 'undefined') return;
  if (window.location.pathname !== '/') return;
  const params = filtersToParams(filters);
  const newUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', newUrl);
}

/** Put the current filters in the URL, after arriving at '/' without them */
export function syncFiltersUrl() {
  const { filters, searchInput } = useAppStore.getState();
  writeUrlFilters({ ...filters, search: searchInput });
}

/* ── Query params builder ───────────────────────────────────── */

function buildQueryParams(
  filters: CardFilters,
  limit: number,
  offset: number,
  preferredLanguage: PreferredLanguage,
  imageLanguage: PreferredLanguage,
): QueryCardsFilters {
  return {
    search: filters.search || undefined,
    searchScope: filters.searchScopes.length ? filters.searchScopes : undefined,
    colors: filters.colors.length ? filters.colors : undefined,
    categories: filters.categories.length ? filters.categories : undefined,
    rarities: filters.rarities.length ? filters.rarities : undefined,
    attributes: filters.attributes.length ? filters.attributes : undefined,
    costMin: filters.costMin,
    costMax: filters.costMax,
    powerMin: filters.powerMin,
    powerMax: filters.powerMax,
    counterMin: filters.counterMin,
    counterMax: filters.counterMax,
    sets: filters.sets.length ? filters.sets : undefined,
    blockMin: filters.blockMin,
    blockMax: filters.blockMax,
    preferredLanguage,
    imageLanguage,
    hideVariants: true,
    limit,
    offset,
  };
}

/* ── Store ────────────────────────────────────────────────────── */

/** `artLanguage`: whose art to show, else the image setting. The same id can be a different art in each (EB02-010_p2). */
type OpenCard = Pick<Card, 'id'> & { artLanguage?: PreferredLanguage };

export interface DeckPageLink {
  name: string | null;
  entries: DeckEntry[];
  change: (card: Card, delta: number) => void;
}

interface AppState {
  loading: boolean;
  error: string | null;
  cards: Card[];
  totalCards: number;
  sets: string[];
  blocks: number[];
  filters: CardFilters;
  searchInput: string;
  limit: number;
  offset: number;
  hasMore: boolean;
  selectedCard: OpenCard | null;
  /** Set while the deck page is up: it owns the open deck, saved or not */
  deckPage: DeckPageLink | null;
  theme: Theme;
  preferredLanguage: PreferredLanguage;
  loadExternalImages: boolean;
  preferAltArt: boolean;
  showCardText: boolean;
  isSlowConnection: boolean;
  slowConnectionOverride: boolean;
  showSlowToast: boolean;
  offlineReady: boolean;
  showOfflineToast: boolean;
  searching: boolean;
  searchLoading: boolean;

  init: () => Promise<void>;
  setFilters: (filters: Partial<CardFilters>) => void;
  setSearchInput: (value: string) => void;
  setSearchFilter: (value: string) => void;
  setSearchScope: (scope: SearchScope) => void;
  resetFilters: () => void;
  loadMore: () => Promise<void>;
  setSelectedCard: (card: OpenCard | null) => void;
  toggleTheme: () => void;
  setPreferredLanguage: (lang: PreferredLanguage) => void;
  imageLanguage: PreferredLanguage;
  setImageLanguage: (lang: PreferredLanguage) => void;
  setLoadExternalImages: (enabled: boolean) => void;
  setPreferAltArt: (enabled: boolean) => void;
  setShowCardText: (enabled: boolean) => void;
  setSlowConnection: (slow: boolean) => void;
  setSlowConnectionOverride: (override: boolean) => void;
  dismissSlowToast: () => void;
  setOfflineReady: (ready: boolean) => void;
  dismissOfflineToast: () => void;
  search: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  loading: true,
  error: null,
  cards: [],
  totalCards: 0,
  sets: [],
  blocks: [],
  filters: readUrlFilters(),
  searchInput: readUrlFilters().search,
  limit: 50,
  offset: 0,
  hasMore: false,
  selectedCard: null,
  deckPage: null,
  theme: getInitialTheme(),
  preferredLanguage: getInitialLanguage(),
  // Card art follows the text language until set on its own
  imageLanguage: (['english', 'japanese'] as const).find((l) => l === localStorage.getItem('optcg-image-language')) ?? getInitialLanguage(),
  loadExternalImages: localStorage.getItem('optcg-external-images') !== 'false',
  preferAltArt: localStorage.getItem('optcg-prefer-alt-art') === 'true',
  // Phones start with art only: the text is on the card already and halves how many fit
  showCardText: (localStorage.getItem('optcg-show-card-text') ?? String(!window.matchMedia('(max-width: 639px)').matches)) === 'true',
  isSlowConnection: false,
  slowConnectionOverride: false,
  showSlowToast: false,
  offlineReady: false,
  showOfflineToast: false,
  searching: false,
  searchLoading: false,

  init: async () => {
    try {
      set({ loading: true, error: null });
      await initDB();
      const [sets, blocks] = await Promise.all([
        querySets(),
        queryBlocks(),
      ]);
      set({ sets, blocks, loading: false });

      const theme = get().theme;
      document.documentElement.classList.toggle('dark', theme === 'dark');

      set({ searching: true });
      await get().search();
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  setFilters: (filters) => {
    const newFilters = { ...get().filters, ...filters };
    writeUrlFilters(newFilters);
    set({ filters: newFilters, offset: 0, hasMore: false, searching: true, ...(filters.search !== undefined ? { searchInput: filters.search } : {}) });
    get().search();
  },

  setSearchInput: (value) => {
    set({ searchInput: value })
    if (searchUrlSyncTimer) clearTimeout(searchUrlSyncTimer)
    searchUrlSyncTimer = setTimeout(() => {
      const { filters } = useAppStore.getState()
      writeUrlFilters({ ...filters, search: value })
    }, 1000)
  },

  setSearchFilter: (value) => {
    const newFilters = { ...get().filters, search: value }
    set({ filters: newFilters, offset: 0, hasMore: false })
    get().search()
  },

  setSearchScope: (scope) => {
    const current = get().filters.searchScopes;
    const next = current.includes(scope) ? current.filter((s) => s !== scope) : [...current, scope];
    const newFilters = { ...get().filters, searchScopes: next };
    writeUrlFilters(newFilters);
    set({ filters: newFilters });
    get().search();
  },

  resetFilters: () => {
    writeUrlFilters(DEFAULT_FILTERS);
    set({ filters: { ...DEFAULT_FILTERS }, searchInput: '', offset: 0, hasMore: false });
    get().search();
  },

  loadMore: async () => {
    const { offset, limit, totalCards, cards, filters, searching, preferredLanguage, imageLanguage } = get();
    if (searching || cards.length >= totalCards) return;

    const newOffset = offset + limit;
    set({ offset: newOffset, searching: true });

    try {
      const { cards: moreCards, total } = await queryCards(
        buildQueryParams(filters, limit, newOffset, preferredLanguage, imageLanguage)
      );
      set({
        cards: [...cards, ...moreCards],
        totalCards: total,
        hasMore: newOffset + moreCards.length < total,
        searching: false,
      });
    } catch (err) {
      console.error('[loadMore]', err);
      set({ searching: false });
    }
  },

  setSelectedCard: (card) => set({ selectedCard: card }),

  toggleTheme: () => {
    set((state) => {
      const newTheme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('optcg-theme', newTheme);
      document.documentElement.classList.toggle('dark', newTheme === 'dark');
      return { theme: newTheme };
    });
  },

  setPreferredLanguage: (lang) => {
    localStorage.setItem('optcg-language', lang);
    set({ preferredLanguage: lang });
    get().search();
  },

  setImageLanguage: (lang) => {
    localStorage.setItem('optcg-image-language', lang);
    set({ imageLanguage: lang });
    get().search();
  },

  setLoadExternalImages: (enabled) => {
    localStorage.setItem('optcg-external-images', String(enabled));
    set({ loadExternalImages: enabled });
  },

  setPreferAltArt: (enabled) => {
    localStorage.setItem('optcg-prefer-alt-art', String(enabled));
    set({ preferAltArt: enabled });
  },

  setShowCardText: (enabled) => {
    localStorage.setItem('optcg-show-card-text', String(enabled));
    set({ showCardText: enabled });
  },

  setSlowConnection: (slow) => {
    if (!slow) {
      set({ isSlowConnection: false, slowConnectionOverride: false, showSlowToast: false });
    } else {
      set({ isSlowConnection: slow, showSlowToast: slow });
    }
  },
  setSlowConnectionOverride: (override) => {
    set({ slowConnectionOverride: override, showSlowToast: false });
  },
  dismissSlowToast: () => {
    set({ showSlowToast: false });
  },

  setOfflineReady: (ready) => {
    set({ offlineReady: ready, showOfflineToast: ready });
  },

  dismissOfflineToast: () => {
    set({ showOfflineToast: false });
  },

  // Always a fresh first page; loadMore handles paging. searching:true blocks loadMore meanwhile.
  search: async () => {
    const { filters, limit, preferredLanguage, imageLanguage } = get();
    set({ offset: 0, hasMore: false, searching: true, searchLoading: true });
    try {
      const { cards, total } = await queryCards(
        buildQueryParams(filters, limit, 0, preferredLanguage, imageLanguage)
      );
      set({
        cards,
        totalCards: total,
        hasMore: cards.length < total,
        searchLoading: false,
        searching: false,
      });
    } catch (err) {
      // Not `error`: that replaces the whole app and is meant for init failures
      console.error('[search]', err);
      set({ searchLoading: false, searching: false });
    }
  },
}));

