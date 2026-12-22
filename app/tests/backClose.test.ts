import { test } from 'node:test';
import assert from 'node:assert/strict';

// A minimal browser history: go() lands later, as in browsers
const entries = ['/'];
let at = 0;
let onPop = () => {};
const location = { get pathname() { return entries[at]; } };
const history = {
  state: null,
  scrollRestoration: 'auto',
  pushState() { entries.splice(++at, Infinity, entries[at - 1]); },
  go(n: number) { setTimeout(() => { at += n; onPop(); }); },
};
Object.assign(globalThis, { window: { location, history, addEventListener: (_: string, fn: () => void) => { onPop = fn; } } });
const { pushOverlay } = await import('../src/lib/backClose.ts');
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
