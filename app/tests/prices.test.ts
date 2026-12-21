import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cheapestPrice, priceChanges } from '../src/lib/prices.ts'

const entry = (rarity: string, price: number) => ({ cid: `${rarity}${price}`, rarity, name: '', h: [['2026-01-01', 1], ['2026-02-01', price]] as [string, number][] })
const data = { updated: '2026-02-01', cards: { 'OP01-120': [entry('SEC', 320), entry('SEC', 220), entry('P-SEC', 3980), entry('P-SEC', 500)], 'ST01-001': [entry('L', 50)] } }

test('base id uses the cheapest regular printing, latest price', () => {
  assert.equal(cheapestPrice(data, 'OP01-120'), 220)
})

test('alt-art id uses the cheapest parallel printing', () => {
  assert.equal(cheapestPrice(data, 'OP01-120_P1'), 500)
  assert.equal(cheapestPrice(data, 'op01-120_p2'), 500)
})

test('promo parallel named パラレル with plain rarity counts as parallel', () => {
  const promo = { ...entry('UC', 780), name: '神の裁き(パラレル)(プレミアムカードコレクション)' }
  const d = { updated: '', cards: { 'OP15-075': [entry('UC', 80), promo] } }
  assert.equal(cheapestPrice(d, 'OP15-075'), 80)
  assert.equal(cheapestPrice(d, 'OP15-075_p1'), 780)
})

test('falls back to any printing, undefined when unknown', () => {
  assert.equal(cheapestPrice(data, 'ST01-001_P1'), 50)
  assert.equal(cheapestPrice(data, 'XX01-001'), undefined)
  assert.equal(cheapestPrice(null, 'OP01-120'), undefined)
})

test('priceChanges groups by date, newest first, biggest yen move first', () => {
  const p = (cid: string, h: [string, number][]) => ({ cid, rarity: 'R', name: '', h })
  const changes = priceChanges({ updated: '2026-01-15', cards: {
    'OP01-001': [p('a', [['2026-01-01', 50], ['2026-01-08', 80], ['2026-01-15', 60]])],
    'OP01-002': [p('b', [['2026-01-01', 1000], ['2026-01-08', 800]]), p('new', [['2026-01-08', 9999]])],
  } })
  const rows = [...changes].map(([date, list]) => [date, list.map((c) => [c.baseId, c.from, c.to])])
  assert.deepEqual(rows, [
    ['2026-01-15', [['OP01-001', 80, 60]]],
    ['2026-01-08', [['OP01-002', 1000, 800], ['OP01-001', 50, 80]]],
  ])
})
