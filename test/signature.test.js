import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// A small localStorage stand-in with a size limit, like the browser's quota.
let quota = Infinity;
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => { if (v.length > quota) throw new Error('QuotaExceededError'); store.set(k, v); },
  removeItem: (k) => store.delete(k),
};
const { savedSignatures } = await import('../src/signature.js');
const sig = (n, size = 10) => ({ src: `data:image/png;base64,${String(n).padStart(size, '0')}`, aspect: 0.5 });

beforeEach(() => { store.clear(); quota = Infinity; });

test('keeps the last 10, newest first', () => {
  for (let i = 1; i <= 12; i++) savedSignatures.add(sig(i));
  const list = savedSignatures.list();
  assert.equal(list.length, 10);
  assert.deepEqual(list.map((s) => s.src), Array.from({ length: 10 }, (_, i) => sig(12 - i).src));
});

test('using one again moves it to the front without a duplicate', () => {
  for (let i = 1; i <= 3; i++) savedSignatures.add(sig(i));
  savedSignatures.add(sig(1));
  assert.deepEqual(savedSignatures.list().map((s) => s.src), [sig(1), sig(3), sig(2)].map((s) => s.src));
});

test('when storage is full the oldest go so the new one is still kept', () => {
  for (let i = 1; i <= 4; i++) savedSignatures.add(sig(i, 1000));
  quota = JSON.stringify([sig(0, 1000), sig(0, 1000), sig(0, 1000)]).length; // room for 3
  savedSignatures.add(sig(5, 1000));
  assert.deepEqual(savedSignatures.list().map((s) => s.src), [sig(5, 1000), sig(4, 1000), sig(3, 1000)].map((s) => s.src));
});

test('remove', () => {
  savedSignatures.add(sig(1));
  savedSignatures.add(sig(2));
  savedSignatures.remove(sig(1).src);
  assert.deepEqual(savedSignatures.list().map((s) => s.src), [sig(2).src]);
});
