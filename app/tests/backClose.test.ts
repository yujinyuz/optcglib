import { test } from 'node:test';
import assert from 'node:assert/strict';

// A minimal browser history: go() lands later, as in browsers
const entries = ['/'];
let at = 0;
let routerPops = 0; // popstate events that get past ours
let onPop: (e: { stopImmediatePropagation: () => void }) => void = () => {};
const location = { get pathname() { return entries[at].split('?')[0]; }, get search() { return entries[at].slice(this.pathname.length); } };
const history = {
  state: null,
  scrollRestoration: 'auto',
  pushState(_state: null, _title: string, url = entries[at]) { entries.splice(++at, Infinity, url); },
  replaceState(_state: null, _title: string, url: string) { entries[at] = url; },
  go(n: number) { setTimeout(() => { at += n; routerPops++; onPop({ stopImmediatePropagation: () => routerPops-- }); }); },
};
Object.assign(globalThis, { window: { location, history, addEventListener: (_: string, fn: typeof onPop) => { onPop = fn; } } });
const { pushOverlay, reconcile } = await import('../src/lib/backClose.ts');
const settle = () => new Promise((r) => setTimeout(r, 20));

test('Back closes only the top overlay and stays on the page', async () => {
  const closed: string[] = [];
  const offCard = pushOverlay(() => closed.push('card'));
  await settle();
  const offZoom = pushOverlay(() => closed.push('zoom'));
  await settle();
  assert.equal(at, 2);
  history.go(-1);
  await settle();
  offZoom();
  await settle();
  assert.deepEqual([closed, at], [['zoom'], 1]);
  history.go(-1);
  await settle();
  offCard();
  await settle();
  assert.deepEqual([closed, at, history.scrollRestoration], [['zoom', 'card'], 0, 'auto']);
});

test('closing by button removes the entry, and a StrictMode remount adds just one', async () => {
  let closed = 0;
  pushOverlay(() => closed++)();
  const off = pushOverlay(() => closed++);
  await settle();
  assert.equal(at, 1);
  off();
  await settle();
  assert.deepEqual([closed, at], [0, 0]);
});

test('an overlay opened while the last one is still leaving history stays open', async () => {
  let closed = 0;
  const first = pushOverlay(() => closed++);
  await settle();
  first();
  await new Promise((r) => setTimeout(r)); // go() called, not landed
  const second = pushOverlay(() => closed++);
  await settle();
  assert.deepEqual([closed, at], [0, 1]);
  second();
  await settle();
  assert.equal(at, 0);
});

test('a link followed from inside an overlay is not undone', async () => {
  const off = pushOverlay(() => {});
  await settle();
  entries[at] = '/prices'; // navigate with replace
  off();
  await settle();
  assert.equal(location.pathname, '/prices');
});

test('an open card shows its own address, and the page gets its address back', async () => {
  entries.splice(0, Infinity, '/?q=luffy');
  at = 0;
  routerPops = 0;
  let card = '/c/OP01-001';
  const offCard = pushOverlay(() => {}, () => card);
  await settle();
  assert.deepEqual(entries, ['/?q=luffy', '/c/OP01-001']);
  card = '/c/OP01-001?lang=japanese'; // same id, other art
  reconcile();
  assert.equal(entries[1], card);
  card = '/c/OP01-002?lang=japanese'; // next card
  reconcile();
  assert.deepEqual(entries, ['/?q=luffy', card]);
  const offZoom = pushOverlay(() => {});
  await settle();
  history.go(-1); // Back closes the zoom: the router must not open the card page
  await settle();
  offZoom();
  await settle();
  assert.deepEqual([entries[at], routerPops], [card, 0]);
  offCard();
  await settle();
  assert.deepEqual([entries[at], routerPops, history.scrollRestoration], ['/?q=luffy', 1, 'auto']);
});
