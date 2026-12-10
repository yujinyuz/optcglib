import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportDeckList, fitGrid, formatDeckList, parseDeckList } from '../src/lib/deck.ts';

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
