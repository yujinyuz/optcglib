import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artFor, changesSinceStart, convert, formatMoney, latestPrice, parseRate, PRICE_SORTS, priceChanges, priciest, printingFor, searchPrices, splitPriceSearch, type PriceData, type PriceMove } from '../src/lib/prices.ts'

const entry = (rarity: string, price: number) => ({ cid: `${rarity}${price}`, rarity, name: '', h: [['2026-01-01', 1], ['2026-02-01', price]] as [string, number][] })
const data = { updated: '2026-02-01', cards: { 'OP01-120': [entry('SEC', 320), entry('SEC', 220), entry('P-SEC', 3980), entry('P-SEC', 500)], 'ST01-001': [entry('L', 50)] } }

const cheapestPrice = (d: PriceData | null, id: string) => {
  const printing = printingFor(d, id)
  return printing && latestPrice(printing)
}

test('base id uses the cheapest regular printing, latest price', () => {
  assert.equal(cheapestPrice(data, 'OP01-120'), 220)
})

test('alt-art id uses the cheapest parallel printing', () => {
  assert.equal(cheapestPrice(data, 'OP01-120_P1'), 500)
  assert.equal(cheapestPrice(data, 'op01-120_p2'), 500)
})

test('priciest picks the highest latest price of any art', () => {
  assert.equal(priciest(data, 'OP01-120')?.cid, 'P-SEC3980')
  assert.equal(priciest(data, 'XX01-001'), undefined)
  assert.equal(priciest(null, 'OP01-120'), undefined)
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

test('guesses the listing from the art\'s set, order and rarity; a pick wins', () => {
  const listing = (cid: string, rarity: string, price: number, name = '') => ({ cid, rarity, name, h: [['2026-01-01', price]] as [string, number][] })
  const art = (id: string, title: string, rarity = 'SuperRare') => ({ card: { id, rarity }, packs: [{ title }] })
  const d = { updated: '', cards: { 'EB01-006': [
    listing('eb01/10010', 'P-SR', 198000), listing('eb01/10009', 'P-SR', 2480), listing('eb01/10008', 'SR', 500),
    listing('promo-eb10/10006', 'SR', 320, '(パラレル)'), listing('prb02/10176', 'SP', 29800, '(パラレル)'),
    listing('prb02/10050', 'SR', 600), listing('st18/10006', 'SR', 780),
  ] } }
  const variants = [
    art('EB01-006', 'EXTRA BOOSTER [EB-01]'), art('EB01-006_p1', 'EXTRA BOOSTER [EB-01]'), art('EB01-006_p2', 'EXTRA BOOSTER [EB-01]'),
    art('EB01-006_p3', 'Promotion card'), art('EB01-006_p4', 'PREMIUM BOOSTER [PRB-02]', 'Special'),
    art('EB01-006_p5', 'STARTER DECK [ST-18]'), art('EB01-006_p6', 'BOOSTER PACK [OP-09]'), art('EB01-006_r1', 'PREMIUM BOOSTER [PRB-02]'),
  ]
  const guess = (suffix: string, cid?: string) => printingFor(d, `EB01-006${suffix}`, variants, cid)?.cid
  assert.equal(guess(''), 'eb01/10008')
  assert.equal(guess('_P1'), 'eb01/10009')
  assert.equal(guess('_P2'), 'eb01/10010')
  assert.equal(guess('_P3'), 'promo-eb10/10006')
  assert.equal(guess('_P4'), 'prb02/10176')
  assert.equal(guess('_P5'), 'st18/10006') // only a regular listing in that set
  assert.equal(guess('_P6'), 'promo-eb10/10006') // set not listed: cheapest parallel
  assert.equal(guess('_R1'), 'prb02/10050')
  assert.equal(guess('_P1', 'eb01/10010'), 'eb01/10010')
  assert.equal(guess('_P1', 'gone/1'), 'eb01/10009')

  const artOf = (cid: string) => artFor(d, d.cards['EB01-006'].find((e) => e.cid === cid)!, variants)
  assert.equal(artOf('eb01/10008'), 'EB01-006')
  assert.equal(artOf('eb01/10009'), 'EB01-006_p1')
  assert.equal(artOf('eb01/10010'), 'EB01-006_p2')
  assert.equal(artOf('promo-eb10/10006'), 'EB01-006_p3') // not _p6, which only falls back to it
  assert.equal(artOf('prb02/10176'), 'EB01-006_p4') // SP
  assert.equal(artOf('st18/10006'), 'EB01-006_p5')
  assert.equal(artOf('prb02/10050'), 'EB01-006_r1')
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

test('convert multiplies yen by the rate, to 2 decimals or whole units', () => {
  assert.equal(convert(1980, 0.4, false), 792)
  assert.equal(convert(30, 0.25, false), 7.5)
  assert.equal(convert(30, 0.25, true), 8)
  assert.equal(convert(50, 0.29, true), 15) // 14.499999999999998 in floating point
})

test('parseRate only accepts positive numbers', () => {
  assert.equal(parseRate('0.25'), 0.25)
  for (const text of ['', '0', '-1', 'abc', 'Infinity']) assert.equal(parseRate(text), undefined)
})

test('formatMoney shows decimals only when there are any', () => {
  assert.equal(formatMoney(792, 'PHP'), '₱792')
  assert.equal(formatMoney(7.5, 'PHP'), '₱7.50')
  assert.match(formatMoney(7.5, 'IDR'), /7,50$/)
})

test('searchPrices needs every word, from its start, and puts the highest price first', () => {
  const p = (cid: string, rarity: string, name_en: string, name: string, price: number) => ({ cid, rarity, name, name_en, h: [['2026-01-01', price]] as [string, number][] })
  const d = { updated: '', cards: {
    'OP01-016': [p('a', 'R', 'Nami', 'ナミ', 100), p('b', 'SP', 'Nami (Parallel)', 'ナミ(パラレル)', 900)],
    'OP01-003': [p('c', 'L', 'Monkey.D.Luffy', 'モンキー・D・ルフィ', 50)],
    'OP02-001': [p('d', 'C', 'Dynamite', 'ダイナマイト', 10)],
  } }
  const found = (q: string, ids: string[] = []) => searchPrices(d, q, new Set(ids)).map((r) => r.entry.cid)
  assert.deepEqual(found('nami'), ['b', 'a'])
  assert.deepEqual(found('NAMI sp'), ['b'])
  assert.deepEqual(found('monkey d luffy'), ['c'])
  assert.deepEqual(found('op01-016'), ['b', 'a'])
  assert.deepEqual(found('フィ'), ['c'])
  assert.deepEqual(found(' - '), [])

  // Cards the home page's search found, narrowed by the listing words
  assert.deepEqual(found('1c blue', ['OP01-016']), ['b', 'a'])
  assert.deepEqual(found('1c blue SP', ['OP01-016']), ['b'])
  assert.deepEqual(found('1c blue parallel', ['OP01-016']), ['b'])
  assert.deepEqual(splitPriceSearch(d, '1c SP blue'), { cards: '1c blue', listing: ['sp'] })
  assert.deepEqual(searchPrices(d, 'sp', null).map((r) => r.entry.cid), ['b'])
})

test('PRICE_SORTS order listings, ones with no earlier price last by change', () => {
  const m = (baseId: string, to: number, from?: number): PriceMove => ({ baseId, to, from, entry: { cid: '', rarity: '', name: '', h: [] } })
  const moves = [m('OP10-001', 500), m('OP02-010', 5000, 6000), m('OP02-009', 200, 100)]
  const order = (sort: keyof typeof PRICE_SORTS) => [...moves].sort(PRICE_SORTS[sort].compare).map((x) => x.baseId)
  assert.deepEqual(order('yen'), ['OP02-010', 'OP02-009', 'OP10-001'])
  assert.deepEqual(order('pct'), ['OP02-009', 'OP02-010', 'OP10-001'])
  assert.deepEqual(order('high'), ['OP02-010', 'OP10-001', 'OP02-009'])
  assert.deepEqual(order('low'), ['OP02-009', 'OP10-001', 'OP02-010'])
  assert.deepEqual(order('number'), ['OP02-009', 'OP02-010', 'OP10-001'])
})

test('changesSinceStart compares the first and latest price, skipping ones back where they began', () => {
  const p = (cid: string, h: [string, number][]) => ({ cid, rarity: 'R', name: '', h })
  const { since, moves } = changesSinceStart({ updated: '2026-01-15', cards: {
    'OP01-001': [p('a', [['2026-01-01', 50], ['2026-01-08', 80], ['2026-01-15', 60]]), p('same', [['2026-01-02', 7]])],
    'OP01-002': [p('back', [['2026-01-01', 10], ['2026-01-08', 20], ['2026-01-15', 10]])],
  } })
  assert.equal(since, '2026-01-01')
  assert.deepEqual(moves.map((m) => [m.entry.cid, m.from, m.to]), [['a', 50, 60]])
})
