import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeCount, exportDeckList, fitGrid, formatDeckList, parseDeckList, openDeck, swapArts } from '../src/lib/deck.ts';

test('parseDeckList reads NxID lines, merges repeats, reports bad lines', () => {
  const { entries, invalid } = parseDeckList('1xOP14-001\r\n4xop16-002\n\n 2 x OP16-002 \n0xOP01-001\nhello\n4xST10-005_p1');
  assert.deepEqual(entries, [
    { count: 1, id: 'OP14-001' },
    { count: 6, id: 'OP16-002' },
    { count: 4, id: 'ST10-005_P1' },
  ]);
  assert.deepEqual(invalid, ['0xOP01-001', 'hello']);
});

test('formatDeckList round-trips through parseDeckList', () => {
  const text = '1xOP14-001\n4xOP16-002';
  assert.equal(formatDeckList(parseDeckList(text).entries), text);
});

test('a picked listing round-trips, survives merging, and is left out of the export', () => {
  const text = '4xEB01-006_P1@promo-eb10/10006\n1xOP14-001';
  const { entries } = parseDeckList(text);
  assert.equal(entries[0].cid, 'promo-eb10/10006');
  assert.equal(formatDeckList(entries), text);
  assert.equal(exportDeckList(entries), '4xEB01-006\n1xOP14-001');
  assert.deepEqual(parseDeckList('1xOP14-001\n1xOP14-001@op14/1\n1xOP14-001@op14/2').entries, [{ count: 3, id: 'OP14-001', cid: 'op14/1' }]);
});

test('exportDeckList strips alt-art suffixes and merges', () => {
  assert.equal(
    exportDeckList([{ count: 2, id: 'OP16-002_P1' }, { count: 1, id: 'OP14-001' }, { count: 2, id: 'OP16-002' }]),
    '4xOP16-002\n1xOP14-001',
  );
});

test('fitGrid picks the column count giving the largest card', () => {
  assert.deepEqual(fitGrid(1, 1000, 700, 0), { cols: 1, size: 500 }); // height-bound
  assert.deepEqual(fitGrid(1, 1000, 700, 0, 14), { cols: 1, size: 490 }); // label row eats height
  assert.deepEqual(fitGrid(4, 1400, 700, 0), { cols: 4, size: 350 }); // one row beats 2x2 (250)
  const { cols, size } = fitGrid(50, 390, 800, 6);
  assert.ok(Math.ceil(50 / cols) * (size * 7 / 5) <= 800 && cols * size <= 390);
});

test('changeCount touches only the row with that art', () => {
  const deck = parseDeckList('2xOP16-002\n2xOP16-002_P1').entries;
  assert.equal(formatDeckList(changeCount(deck, 'OP16-002_P1', 1)), '2xOP16-002\n3xOP16-002_P1');
  assert.equal(formatDeckList(changeCount(deck, 'OP16-002', -2)), '2xOP16-002_P1');
});

test('changeCount from search bumps one alt-art row, or adds a new card', () => {
  const deck = parseDeckList('2xOP16-002_P1\n1xOP16-002_P2').entries;
  assert.equal(formatDeckList(changeCount(deck, 'OP16-002', 1)), '3xOP16-002_P1\n1xOP16-002_P2');
  assert.equal(formatDeckList(changeCount([], 'OP16-002', 1)), '1xOP16-002');
});

test('swapArts merges into a row that already has the new art, and drops the old pick', () => {
  const deck = parseDeckList('2xOP16-002@op16/1\n1xOP14-001@op14/1\n2xOP16-002_P1').entries;
  assert.equal(formatDeckList(swapArts(deck, new Map([['OP16-002', 'OP16-002_P1']]))), '4xOP16-002_P1\n1xOP14-001@op14/1');
});

test('openDeck picks the saved deck a list belongs to, or none for a shared one', () => {
  const decks = new Map([['Red', '4xOP16-002'], ['Blue', '1xOP14-001']]);
  assert.deepEqual(openDeck(decks, 'Blue', null), { name: 'Blue', text: '1xOP14-001' });
  assert.deepEqual(openDeck(decks, 'Gone', null), { name: 'Red', text: '4xOP16-002' });
  assert.equal(openDeck(decks, 'Blue', '1xop14-001').name, 'Blue');
  assert.equal(openDeck(decks, 'Blue', '4xOP16-002').name, 'Red'); // switched in another tab
  assert.deepEqual(openDeck(decks, 'Blue', '2xOP01-001'), { name: null, text: '2xOP01-001' });
  assert.equal(openDeck(decks, 'Blue', 'broken').name, null); // must not wipe a deck
  assert.equal(openDeck(new Map([['My deck', '']]), null, '2xOP01-001').name, 'My deck');
});
