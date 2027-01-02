export interface Card {
  id: string;
  base_id: string;
  name: string;
  rarity: string;
  category: string;
  cost: number | null;
  power: number | null;
  counter: number | null;
  effect: string | null;
  trigger_text: string | null;
  colors: string[];
  attributes: string[];
  types: string[];
  block_number: number | null;
  img_url: string | null;
  has_parallel: boolean;
}

export type SearchScope = 'name' | 'effect' | 'trigger' | 'type';

export interface CardFilters {
  search: string;
  searchScopes: SearchScope[];
  colors: string[];
  categories: string[];
  rarities: string[];
  attributes: string[];
  costMin: number | null;
  costMax: number | null;
  powerMin: number | null;
  powerMax: number | null;
  counterMin: number | null;
  counterMax: number | null;
  sets: string[];
  blockMin: number | null;
  blockMax: number | null;
}

export const DEFAULT_FILTERS: CardFilters = {
  search: '',
  searchScopes: [],
  colors: [],
  categories: [],
  rarities: [],
  attributes: [],
  costMin: null,
  costMax: null,
  powerMin: null,
  powerMax: null,
  counterMin: null,
  counterMax: null,
  sets: [],
  blockMin: null,
  blockMax: null,
};

export const ALL_COLORS = ['Red', 'Blue', 'Green', 'Purple', 'Black', 'Yellow'];
export const ALL_CATEGORIES = ['Leader', 'Character', 'Event', 'Stage', 'Don'];
export const ALL_RARITIES = ['Common', 'Uncommon', 'Rare', 'SuperRare', 'SecretRare', 'Leader', 'Special', 'TreasureRare', 'Promo'];
export const ALL_ATTRIBUTES = ['Strike', 'Slash', 'Ranged', 'Wisdom', 'Special'] as const;

export const RARITY_SHORT: Record<string, string> = {
  Common: 'C',
  Uncommon: 'UC',
  Rare: 'R',
  SuperRare: 'SR',
  SecretRare: 'SEC',
  Leader: 'L',
  Special: 'SP',
  TreasureRare: 'TR',
  Promo: 'P',
};

export const RARITY_FULL: Record<string, string> = {
  C: 'Common',
  UC: 'Uncommon',
  R: 'Rare',
  SR: 'Super Rare',
  SEC: 'Secret Rare',
  L: 'Leader',
  SP: 'Special',
  TR: 'Treasure Rare',
  P: 'Promo',
};

export const COLOR_HEX: Record<string, string> = {
  Red: '#e74c3c',
  Blue: '#3498db',
  Green: '#2ecc71',
  Purple: '#9b59b6',
  Black: '#2c3e50',
  Yellow: '#f1c40f',
};

export const CATEGORY_COLORS: Record<string, string> = {
  Leader: '#f59e0b',    // amber
  Character: '#06b6d4', // cyan
  Event: '#f97316',     // orange
  Stage: '#8b5cf6',     // violet
  Don: '#ec4899',       // pink
};


/** The same hues as text: dark enough on white, light enough on navy (WCAG AA) */
export const CATEGORY_TEXT: Record<string, string> = {
  Leader: 'text-amber-700 dark:text-amber-400',
  Character: 'text-cyan-700 dark:text-cyan-400',
  Event: 'text-orange-700 dark:text-orange-400',
  Stage: 'text-violet-700 dark:text-violet-400',
  Don: 'text-pink-700 dark:text-pink-400',
};

/** Card art language order. The worker's SQL and the UI's picks both read this, so offline-cached images match. */
export const IMAGE_LANGUAGE_ORDER = {
  english: ['english', 'english-asia', 'japanese'],
  japanese: ['japanese', 'english-asia', 'english'],
} as const
