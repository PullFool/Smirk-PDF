import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourcePages, rotate, remove, move, insertBlank, insertSource, parseRange, formatRange, entrySize } from '../src/pages.js';

const ids = (list) => list.map((e) => (e.blank ? 'blank' : `${e.src}:${e.page}`));
const five = () => sourcePages(0, 5);

test('rotate turns only the chosen pages and wraps around', () => {
  const l = five();
  let r = rotate(l, [l[1].id], 90);
  assert.deepEqual(r.map((e) => e.rot), [0, 90, 0, 0, 0]);
  r = rotate(r, [l[1].id], -180);
  assert.equal(r[1].rot, 270);
  assert.equal(l[1].rot, 0, 'original list untouched');
});

test('a blank page turns like any other page', () => {
  const l = insertBlank(five(), 0, { w: 100, h: 200 });
  const r = rotate(l, [l[1].id], 90);
  assert.equal(r[1].rot, 90);
  assert.deepEqual(entrySize(r[1], []), { w: 200, h: 100 });
});

test('remove deletes pages but never the last one', () => {
  const l = five();
  assert.deepEqual(ids(remove(l, [l[0].id, l[4].id])), ['0:1', '0:2', '0:3']);
  assert.throws(() => remove(l, l.map((e) => e.id)), /at least one page/);
});

test('move puts pages before a target, keeping their order', () => {
  const l = five();
  assert.deepEqual(ids(move(l, [l[3].id], 0)), ['0:3', '0:0', '0:1', '0:2', '0:4']);
  assert.deepEqual(ids(move(l, [l[0].id, l[2].id], 5)), ['0:1', '0:3', '0:4', '0:0', '0:2']);
  assert.deepEqual(ids(move(l, [l[0].id], 3)), ['0:1', '0:2', '0:0', '0:3', '0:4']);
  // Dropped onto itself: nothing changes.
  assert.deepEqual(ids(move(l, [l[2].id, l[3].id], 3)), ids(l));
});

test('insert a blank page or another file', () => {
  const l = five();
  assert.deepEqual(ids(insertBlank(l, -1, { w: 1, h: 1 })).slice(0, 2), ['blank', '0:0']);
  assert.deepEqual(ids(insertSource(l, 1, 1, 2)), ['0:0', '0:1', '1:0', '1:1', '0:2', '0:3', '0:4']);
});

test('parseRange understands lists, ranges and open ends', () => {
  assert.deepEqual(parseRange('1-3, 5', 10), [0, 1, 2, 4]);
  assert.deepEqual(parseRange('8-', 10), [7, 8, 9]);
  assert.deepEqual(parseRange('-2', 10), [0, 1]);
  assert.deepEqual(parseRange('3,1,3', 10), [0, 2]);
  assert.throws(() => parseRange('', 10), /Enter the pages/);
  assert.throws(() => parseRange('0', 10), /from 1 to 10/);
  assert.throws(() => parseRange('4-2', 10), /from 1 to 10/);
  assert.throws(() => parseRange('abc', 10), /not a page/);
});

test('formatRange writes positions back as text', () => {
  assert.equal(formatRange([0, 1, 2, 4, 7, 8]), '1-3, 5, 8-9');
  assert.equal(formatRange([3]), '4');
});

test('entrySize swaps width and height for quarter turns', () => {
  const sizes = [[{ w: 100, h: 200 }]];
  assert.deepEqual(entrySize({ src: 0, page: 0, rot: 90 }, sizes), { w: 200, h: 100 });
  assert.deepEqual(entrySize({ src: 0, page: 0, rot: 180 }, sizes), { w: 100, h: 200 });
});
