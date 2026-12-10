// Run: npm test (node --test, no extra dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildFtsQuery, parseCostFromSearch } from '../src/lib/search.ts';

test('parseCostFromSearch pulls cost shortcuts out of the text', () => {
  assert.deepEqual(parseCostFromSearch('7c luffy'), { search: 'luffy', cost: 7 });
  assert.deepEqual(parseCostFromSearch('zoro cost:5'), { search: 'zoro', cost: 5 });
  assert.deepEqual(parseCostFromSearch('10cost'), { search: '', cost: 10 });
  assert.deepEqual(parseCostFromSearch('luffy'), { search: 'luffy', cost: null });
});

test('buildFtsQuery quotes each word as a prefix term', () => {
  assert.equal(buildFtsQuery('zoro  straw'), '"zoro*" "straw*"');
  assert.equal(buildFtsQuery('luf*'), '"luf*"');
  assert.equal(buildFtsQuery('"'), '');
  // Punctuation-only words have no tokens; as a term they would match nothing and sink the whole AND
  assert.equal(buildFtsQuery('sanji & pudding'), '"sanji*" "pudding*"');
});

test('FTS syntax chars in user input do not break MATCH', async () => {
  const initSqlJs = createRequire(import.meta.url)('sql.js');
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run('CREATE VIRTUAL TABLE cards_fts USING fts4(card_id, search_text)');
  db.run("INSERT INTO cards_fts VALUES ('OP01-001', 'OP01-001 Roronoa Zoro (Rush) Straw Hat Crew')");
  const count = (raw: string) =>
    db.exec('SELECT count(*) FROM cards_fts WHERE search_text MATCH ?', [buildFtsQuery(raw)])[0].values[0][0];

  for (const raw of ['"zoro', '(zoro', 'zoro)', '(Rush)', 'OP01-001', 'zoro (rush', 'ror', 'roronoa & zoro', 'roronoa - zoro']) {
    assert.equal(count(raw), 1, raw);
  }
  assert.equal(count('luffy'), 0);
});
