import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportDeckList, formatDeckList, parseDeckList } from '../src/lib/deck.ts';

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
