// All SQL the app runs. Pure functions over a sql.js Database, so tests can call them in Node.
import type { Database } from 'sql.js';
import { buildFtsQuery, parseCostFromSearch, splitJapanese } from './search.ts';
import { IMAGE_LANGUAGE_ORDER } from '../types.ts';

export type QueryCardsFilters = {
  search?: string;
  searchScope?: ('name' | 'effect' | 'trigger' | 'type')[];
  colors?: string[];
  categories?: string[];
  rarities?: string[];
  attributes?: string[];
  costMin?: number | null;
  costMax?: number | null;
  powerMin?: number | null;
  powerMax?: number | null;
  counterMin?: number | null;
  counterMax?: number | null;
  sets?: string[];
  blockMin?: number | null;
  blockMax?: number | null;
  hideVariants?: boolean;
  preferredLanguage?: 'english' | 'japanese';
  imageLanguage?: 'english' | 'japanese';
  limit?: number;
  offset?: number;
};

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* ── Query Builder ─────────────────────────────────────────────── */

class QueryBuilder {
  private ctes: Array<{ sql: string; params: (string | number | null)[] }> = [];
  private joins: string[] = [];
  private conditions: Array<{ sql: string; params: (string | number | null)[] }> = [];

  private allParams(): (string | number | null)[] {
    const cteParams = this.ctes.flatMap((c) => c.params);
    const conditionParams = this.conditions.flatMap((c) => c.params);
    return [...cteParams, ...conditionParams];
  }

  withCte(name: string, sql: string, ...params: (string | number | null)[]) {
    this.ctes.push({ sql: `${name} AS (${sql})`, params });
    return this;
  }

  join(tableExpr: string) {
    this.joins.push(`JOIN ${tableExpr}`);
    return this;
  }

  leftJoin(tableExpr: string) {
    this.joins.push(`LEFT JOIN ${tableExpr}`);
    return this;
  }

  where(sql: string, ...params: (string | number | null)[]) {
    this.conditions.push({ sql, params });
    return this;
  }

  private cteSql() {
    return this.ctes.length ? `WITH ${this.ctes.map((c) => c.sql).join(', ')} ` : '';
  }

  private joinSql() {
    return this.joins.join(' ');
  }

  private whereSql() {
    const sqls = this.conditions.map((c) => c.sql);
    return sqls.length ? `WHERE ${sqls.join(' AND ')}` : '';
  }

  count(from: string): { sql: string; params: (string | number | null)[] } {
    const sql = `${this.cteSql()}SELECT COUNT(*) as total FROM ${from} ${this.joinSql()} ${this.whereSql()}`.trim();
    return { sql, params: this.allParams() };
  }

  select(cols: string, from: string, limit?: number, offset?: number): { sql: string; params: (string | number | null)[] } {
    let sql = `${this.cteSql()}SELECT ${cols} FROM ${from} ${this.joinSql()} ${this.whereSql()}`.trim();
    sql += ' ORDER BY c.sort_order, c.id';
    const finalParams = [...this.allParams()];
    if (limit !== undefined) { sql += ' LIMIT ?'; finalParams.push(limit); }
    if (offset !== undefined) { sql += ' OFFSET ?'; finalParams.push(offset); }
    return { sql, params: finalParams };
  }
}

const JP_TRANSLATION_JOIN = "card_translations t ON c.base_id = t.card_id AND t.language = 'japanese'";

const NOT_LEADER = "c.category != 'Leader'"; // a leader's cost column holds its life

// Cards with no effect text have '-' in the data
function buildCardColumns(preferredLanguage?: 'english' | 'japanese'): string {
  if (preferredLanguage === 'japanese') {
    return `c.id, c.base_id, COALESCE(t.name, c.name), c.rarity, c.category, c.cost, c.power, c.counter,
            NULLIF(COALESCE(t.effect, c.effect), '-'), COALESCE(t.trigger_text, c.trigger_text), c.block_number,
            c.colors_json, c.attributes_json, COALESCE(t.types_json, c.types_json)`;
  }
  return `c.id, c.base_id, c.name, c.rarity, c.category, c.cost, c.power, c.counter,
          NULLIF(c.effect, '-'), c.trigger_text, c.block_number,
          c.colors_json, c.attributes_json, c.types_json`;
}

function rowToCard(row: (string | number | null)[]): Record<string, unknown> {
  return {
    id: row[0], base_id: row[1], name: row[2], rarity: row[3], category: row[4],
    cost: row[5], power: row[6], counter: row[7],
    effect: row[8], trigger_text: row[9], block_number: row[10],
    colors: parseJsonArray(row[11] as string | null),
    attributes: parseJsonArray(row[12] as string | null),
    types: parseJsonArray(row[13] as string | null),
    has_parallel: false,
  };
}

export function queryCards(db: Database, filters: QueryCardsFilters): { cards: unknown[]; total: number } {
  const q = new QueryBuilder();

  if (filters.search) {
    let raw = filters.search.trim();
    const scopes = filters.searchScope;
    const parsed = parseCostFromSearch(raw);
    if (parsed.cost != null) {
      q.where(`c.cost = ? AND ${NOT_LEADER}`, parsed.cost);
      raw = parsed.search;
    }

    // Contains-match where % and _ typed by the user are literal (paired with ESCAPE '\\')
    const contains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
    const like = contains(raw);
    if (!scopes?.length) {
      const { japanese, rest } = splitJapanese(raw);
      for (const word of japanese) q.where(`c.id IN (SELECT card_id FROM cards_fts WHERE search_text LIKE ? ESCAPE '\\')`, contains(word));
      const ftsQuery = buildFtsQuery(rest);
      if (ftsQuery) q.withCte(
        '_search_ids',
        `SELECT card_id as id FROM cards_fts WHERE search_text MATCH ? UNION SELECT id FROM cards WHERE id LIKE ? ESCAPE '\\' OR base_id LIKE ? ESCAPE '\\'`,
        ftsQuery,
        contains(rest),
        contains(rest)
      ).join('_search_ids _s ON c.id = _s.id');
    } else if (raw) {
      const colClauses: string[] = [];
      const colParams: string[] = [];
      for (const s of scopes) {
        if (s === 'type') {
          colClauses.push(`c.base_id IN (SELECT card_id FROM card_types WHERE type LIKE ? ESCAPE '\\')`);
          colParams.push(like);
          // card_types holds English types; Japanese ones live in the translation's types_json
          if (filters.preferredLanguage === 'japanese') {
            colClauses.push(`t.types_json LIKE ? ESCAPE '\\'`);
            colParams.push(like);
          }
        } else {
          const col = s === 'name' ? 'name' : s === 'effect' ? 'effect' : 'trigger_text';
          // JP_TRANSLATION_JOIN is added below when Japanese is preferred
          const expr = filters.preferredLanguage === 'japanese' ? `COALESCE(t.${col}, c.${col})` : `c.${col}`;
          colClauses.push(`${expr} LIKE ? ESCAPE '\\'`);
          colParams.push(like);
        }
      }
      q.where(`(${colClauses.join(' OR ')})`, ...colParams);
    }
  }


  // Array-based filter mapping for IN/subquery filters
  const arrayFilters: { key: keyof QueryCardsFilters; buildWhere: (values: string[]) => { sql: string; params: string[] } }[] = [
    { key: 'categories', buildWhere: (vals) => ({ sql: `c.category IN (${placeholders(vals.length)})`, params: vals }) },
    // Any art of the card: SP and TR only exist as variants, which the grid hides
    { key: 'rarities', buildWhere: (vals) => ({ sql: `c.base_id IN (SELECT base_id FROM cards WHERE rarity IN (${placeholders(vals.length)}))`, params: vals }) },
    { key: 'attributes', buildWhere: (vals) => ({ sql: `c.base_id IN (SELECT card_id FROM card_attributes WHERE attribute IN (${placeholders(vals.length)}))`, params: vals }) },
    { key: 'colors', buildWhere: (vals) => ({ sql: `c.base_id IN (SELECT card_id FROM card_colors WHERE color IN (${placeholders(vals.length)}))`, params: vals }) },
    { key: 'sets', buildWhere: (vals) => {
      const clauses = vals.map(() => 'c.id LIKE ?').join(' OR ');
      // Also cards printed in that set's pack under another ID prefix (e.g. OP12-023_r1 in ST-32);
      // matched by base_id because the grid hides variants
      return {
        sql: `(${clauses} OR c.base_id IN (SELECT cv.base_id FROM cards cv JOIN card_packs cp ON cp.card_id = cv.id JOIN packs p ON p.id = cp.pack_id AND p.language = cp.language WHERE REPLACE(p.label, '-', '') IN (${placeholders(vals.length)})))`,
        params: [...vals.map(s => `${s}-%`), ...vals],
      };
    }},
  ];

  for (const filter of arrayFilters) {
    const values = filters[filter.key] as string[] | undefined;
    if (values?.length) {
      const { sql, params } = filter.buildWhere(values);
      q.where(sql, ...params);
    }
  }

  if (filters.costMin != null) q.where(`c.cost >= ? AND ${NOT_LEADER}`, filters.costMin);
  if (filters.costMax != null) q.where(`c.cost <= ? AND ${NOT_LEADER}`, filters.costMax);
  if (filters.powerMin != null) q.where('c.power >= ?', filters.powerMin);
  if (filters.powerMax != null) q.where('c.power <= ?', filters.powerMax);
  if (filters.counterMin != null) q.where('c.counter >= ?', filters.counterMin);
  if (filters.counterMax != null) q.where('c.counter <= ?', filters.counterMax);
  if (filters.blockMin != null) q.where('(c.block_number >= ? OR c.block_number IS NULL)', filters.blockMin);
  if (filters.blockMax != null) q.where('(c.block_number <= ? OR c.block_number IS NULL)', filters.blockMax);
  if (filters.hideVariants) {
    q.where('c.base_id = c.id');
  }

  if (filters.preferredLanguage === 'japanese') {
    q.leftJoin(JP_TRANSLATION_JOIN);
  }

  const limit = filters.limit || 50;
  const offset = filters.offset || 0;

  const countQ = q.count('cards c');
  const countRes = db.exec(countQ.sql, countQ.params);
  const total = (countRes[0]?.values[0]?.[0] as number) || 0;

  const dataQ = q.select(buildCardColumns(filters.preferredLanguage) + `, (SELECT ${imageCoalesce(filters.imageLanguage)} FROM card_images ci WHERE ci.card_id = c.id AND ci.img_full_url != '') as img_url, EXISTS(SELECT 1 FROM cards cv WHERE cv.base_id = c.base_id AND INSTR(cv.id, '_p') > 0) as has_parallel`, 'cards c', limit, offset);
  const dataRes = db.exec(dataQ.sql, dataQ.params);

  const cards: unknown[] = [];
  if (dataRes[0]) {
    for (const row of dataRes[0].values) {
      const card = rowToCard(row);
      (card as Record<string, unknown>).img_url = row[14] || null;
      (card as Record<string, unknown>).has_parallel = !!row[15];
      cards.push(card);
    }
  }

  return { cards, total };
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',');
}

export function querySets(db: Database): string[] {
  const result = db.exec("SELECT DISTINCT SUBSTR(id, 1, INSTR(id, '-') - 1) as prefix FROM cards ORDER BY prefix");
  if (!result[0]) return [];
  return result[0].values.map((row) => row[0] as string);
}

export function queryBlocks(db: Database): number[] {
  const result = db.exec('SELECT DISTINCT block_number FROM cards WHERE block_number IS NOT NULL ORDER BY block_number');
  if (!result[0]) return [];
  return result[0].values.map((row) => row[0] as number);
}

export function getStats(db: Database): { totalCards: number } {
  const result = db.exec('SELECT COUNT(*) FROM cards');
  const totalCards = result[0]?.values[0]?.[0] as number | undefined || 0;
  return { totalCards };
}

export function getCardById(db: Database, id: string, preferredLanguage?: 'english' | 'japanese', imageLanguage = preferredLanguage): unknown | null {
  const translationJoin = preferredLanguage === 'japanese' ? ` LEFT JOIN ${JP_TRANSLATION_JOIN}` : '';
  const result = db.exec(
    `SELECT ${buildCardColumns(preferredLanguage)}, ${imageCoalesce(imageLanguage)} as img_url,
       EXISTS(SELECT 1 FROM cards cv WHERE cv.base_id = c.base_id AND INSTR(cv.id, '_p') > 0) as has_parallel
     FROM cards c${translationJoin}
     LEFT JOIN card_images ci ON c.id = ci.card_id AND ci.img_full_url != ''
     WHERE UPPER(c.id) = UPPER(?)
     GROUP BY c.id`,
    [id]
  );
  const row = result[0]?.values[0];
  if (!row) return null;
  return { ...rowToCard(row), img_url: row[14] || null, has_parallel: !!row[15] };
}

export function getCardPacks(db: Database, cardId: string): unknown[] {
  // Get all variant IDs from cards table via base_id
  const baseIdResult = db.exec(
    `SELECT base_id FROM cards WHERE id = ?`,
    [cardId]
  );
  const baseId = baseIdResult[0]?.values[0]?.[0] as string | null || cardId;

  const result = db.exec(
    `SELECT DISTINCT p.label, MIN(p.raw_title) as raw_title
     FROM card_packs cp
     JOIN packs p ON cp.pack_id = p.id AND cp.language = p.language
     WHERE cp.card_id IN (SELECT id FROM cards WHERE base_id = ?) AND p.label != '' AND p.label IS NOT NULL
     GROUP BY p.label
     ORDER BY p.label`,
    [baseId]
  );
  if (!result[0]) return [];
  return result[0].values.map((row) => ({
    packId: row[0], label: row[0], rawTitle: row[1],
  }));
}

export function getCardVariants(db: Database, cardId: string, preferredLanguage?: 'english' | 'japanese'): { variants: unknown[] } {
  const translationJoin = preferredLanguage === 'japanese' ? ` LEFT JOIN ${JP_TRANSLATION_JOIN}` : '';

  const baseIdResult = db.exec(
    `SELECT base_id FROM cards WHERE id = ?`,
    [cardId]
  );
  const baseId = baseIdResult[0]?.values[0]?.[0] as string | null || cardId;

  const variantsResult = db.exec(
    `SELECT ${buildCardColumns(preferredLanguage)}
     FROM cards c${translationJoin}
     WHERE c.base_id = ?
     ORDER BY c.id`,
    [baseId]
  );

  if (!variantsResult[0]) return { variants: [] };

  const variants: unknown[] = [];

  for (const row of variantsResult[0].values) {
    const variantCard = rowToCard(row);

    const imagesResult = db.exec(
      `SELECT language, img_full_url FROM card_images
       WHERE card_id = ? AND img_full_url IS NOT NULL AND img_full_url != ''
       ORDER BY CASE language WHEN 'english' THEN 0 WHEN 'english-asia' THEN 1 WHEN 'japanese' THEN 2 ELSE 3 END`,
      [variantCard.id as string]
    );
    const images = imagesResult[0]
      ? imagesResult[0].values.map((imgRow) => ({ language: imgRow[0] as string, imgUrl: imgRow[1] as string | null }))
      : [];

    const packsResult = db.exec(
      `SELECT DISTINCT p.raw_title, p.language FROM packs p
       JOIN card_packs cp ON p.id = cp.pack_id
       WHERE cp.card_id = ?
       ORDER BY CASE WHEN p.language = 'english' THEN 0 ELSE 1 END, p.id`,
      [variantCard.id as string]
    );
    const packs = packsResult[0]
      ? packsResult[0].values.map((row) => ({ title: row[0] as string, language: row[1] as string }))
      : [];

    variants.push({
      card: variantCard,
      images,
      packs,
    });
  }

  return { variants };
}

// Best image per card from rows of card_images ci, in IMAGE_LANGUAGE_ORDER (shared with the UI)
function imageCoalesce(lang?: 'english' | 'japanese'): string {
  const order = IMAGE_LANGUAGE_ORDER[lang === 'japanese' ? 'japanese' : 'english'];
  return `COALESCE(${order.map((l) => `MAX(CASE WHEN ci.language = '${l}' THEN ci.img_full_url END)`).join(', ')})`;
}

export function queryImageUrlsBySets(db: Database, sets: string[], imageLanguage?: 'english' | 'japanese'): string[] {
  if (!sets.length) return [];
  const clauses = sets.map(() => 'c.id LIKE ?').join(' OR ');
  const params = sets.map((s) => `${s}-%`);

  const result = db.exec(
    `SELECT ${imageCoalesce(imageLanguage)} as img_url
     FROM cards c
     LEFT JOIN card_images ci ON c.id = ci.card_id
     WHERE (${clauses})
       AND ci.img_full_url IS NOT NULL AND ci.img_full_url != ''
     GROUP BY c.id
     HAVING img_url IS NOT NULL`,
    params
  );
  if (!result[0]) return [];
  return result[0].values.map((row) => row[0] as string);
}

export function queryAllSetImageUrls(db: Database, imageLanguage?: 'english' | 'japanese'): Record<string, string[]> {
  const result = db.exec(
    `SELECT SUBSTR(c.id, 1, INSTR(c.id, '-') - 1) as set_prefix, ${imageCoalesce(imageLanguage)} as img_url
     FROM cards c
     LEFT JOIN card_images ci ON c.id = ci.card_id
     WHERE ci.img_full_url IS NOT NULL AND ci.img_full_url != ''
     GROUP BY c.id
     HAVING img_url IS NOT NULL`
  );
  const map: Record<string, string[]> = {};
  if (!result[0]) return map;
  for (const row of result[0].values) {
    const set = row[0] as string;
    const url = row[1] as string;
    if (!map[set]) map[set] = [];
    map[set].push(url);
  }
  return map;
}
