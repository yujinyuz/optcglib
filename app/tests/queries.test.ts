// The worker's SQL, run against the real seeded DB (../optcg.db)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { getCardById, queryCards } from '../src/lib/queries.ts';
import { SEARCH_EXAMPLES } from '../src/lib/search.ts';
import { ALL_RARITIES } from '../src/types.ts';

const require = createRequire(import.meta.url);
const SQL = await require('sql.js')();
const db = new SQL.Database(readFileSync(new URL('../../optcg.db', import.meta.url)));

type Row = { id: string; name: string; img_url: string | null };
const find = (filters: Parameters<typeof queryCards>[1]) =>
  queryCards(db, { hideVariants: true, limit: 500, ...filters }) as { cards: Row[]; total: number };

test('cards without an effect have none, not a dash', () => {
  const [id] = db.exec("SELECT id FROM cards WHERE effect = '-' AND id = base_id LIMIT 1")[0].values[0] as [string];
  for (const language of ['english', 'japanese'] as const) {
    assert.equal((getCardById(db, id, language) as { effect: string | null }).effect, null);
  }
});

test('scoped search reads Japanese name and type text in Japanese mode', () => {
  const jp = find({ search: 'ルフィ', searchScope: ['name'], preferredLanguage: 'japanese' });
  assert.ok(jp.total > 50, `only ${jp.total} Japanese name matches`);
  assert.equal(find({ search: 'ルフィ', searchScope: ['name'], preferredLanguage: 'english' }).total < jp.total, true);
  assert.ok(find({ search: '麦わらの一味', searchScope: ['type'], preferredLanguage: 'japanese' }).total > 50);
});

test('unscoped search finds Japanese words inside a sentence, and Japanese types', () => {
  for (const [word, scope] of [['レスト', 'effect'], ['海軍', 'type']] as const) {
    const scoped = find({ search: word, searchScope: [scope], preferredLanguage: 'japanese' });
    assert.ok(scoped.total > 200 && find({ search: word }).total >= scoped.total, word);
  }
  const mixed = find({ search: 'OP01 ルフィ' });
  assert.ok(mixed.total > 0 && mixed.total < find({ search: 'ルフィ' }).total);
});

test('cost searches and filters leave out leaders, whose cost is their life', () => {
  for (const f of [{ search: '5c' }, { costMin: 5 }, { costMax: 5 }]) {
    const { cards } = find({ ...f, limit: 5000 }) as unknown as { cards: { category: string }[] };
    assert.ok(cards.length > 0 && cards.every((c) => c.category !== 'Leader'));
  }
});

test('color filter includes Japanese-only promos', () => {
  assert.deepEqual(find({ search: 'P-120', colors: ['Yellow'] }).cards.map((c) => c.id), ['P-120']);
});

test('words joined by & are found', () => {
  assert.ok(find({ search: 'Sanji & Pudding' }).cards.some((c) => c.id === 'EB02-035'));
});

test('% and _ in a search are literal, not wildcards', () => {
  assert.equal(find({ search: '%', searchScope: ['name'] }).total, 0);
  assert.equal(find({ search: '_', searchScope: ['name'] }).total, 0);
});

test('image follows the image language', () => {
  const [en] = find({ search: 'OP01-001', imageLanguage: 'english' }).cards;
  const [jp] = find({ search: 'OP01-001', imageLanguage: 'japanese' }).cards;
  assert.match(en.img_url!, /\/\/en\.onepiece-cardgame/);
  assert.match(jp.img_url!, /\/\/www\.onepiece-cardgame/);
});

test('filters narrow and paging adds up', () => {
  const all = find({});
  const red = find({ colors: ['Red'] });
  assert.ok(red.total > 0 && red.total < all.total);
  const page2 = queryCards(db, { hideVariants: true, limit: 50, offset: 50 }) as { cards: Row[] };
  assert.equal(page2.cards[0].id, all.cards[50].id);
  assert.ok(find({ search: '7c' }).total > 0);
});

test('every rarity filter finds cards, even rarities only alt arts have', () => {
  for (const r of ALL_RARITIES) assert.ok(find({ rarities: [r] }).total > 0, r);
});

test('every example search in the search boxes finds cards', () => {
  for (const s of SEARCH_EXAMPLES) assert.ok(find({ search: s }).total > 0, s);
});
