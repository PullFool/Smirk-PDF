import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axes, localToPdf, pdfToLocal, translate, addAnnot, replaceAnnot, removeAnnot, hasAnnots, arrowHead, simplify, textLines } from '../src/annots.js';
import { sourcePages, rotate } from '../src/pages.js';

const close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6);

test('axes: right and down as seen on screen, in PDF space (y up)', () => {
  assert.deepEqual(axes(0), { u: [1, 0], v: [0, -1] });
  // View turned 90° clockwise: screen-right is PDF up, screen-down is PDF right.
  assert.deepEqual(axes(90), { u: [0, 1], v: [1, 0] });
  assert.deepEqual(axes(180), { u: [-1, 0], v: [0, 1] });
});

test('localToPdf and pdfToLocal are inverses', () => {
  for (const rot of [0, 90, 180, 270]) {
    const a = { x: 100, y: 700, rot };
    const p = localToPdf(a, 30, 12);
    assert.ok(close(pdfToLocal(a, ...p), [30, 12]), `rot ${rot}`);
  }
  assert.ok(close(localToPdf({ x: 100, y: 700, rot: 0 }, 30, 12), [130, 688]));
});

test('translate moves every kind of annotation', () => {
  assert.deepEqual(translate({ type: 'text', x: 1, y: 2 }, 10, 20), { type: 'text', x: 11, y: 22 });
  assert.deepEqual(translate({ type: 'ink', points: [[0, 0], [1, 1]] }, 1, 1).points, [[1, 1], [2, 2]]);
  assert.deepEqual(translate({ type: 'arrow', x1: 0, y1: 0, x2: 5, y2: 5 }, 1, 2), { type: 'arrow', x1: 1, y1: 2, x2: 6, y2: 7 });
});

test('add, replace and remove on a page keep the rest untouched', () => {
  const l = sourcePages(0, 2);
  let r = addAnnot(l, l[1].id, { id: 'x', type: 'text', text: 'hi' });
  assert.equal(r[0], l[0], 'other page is the same object');
  assert.equal(r[1].annots.length, 1);
  assert.ok(hasAnnots(r) && !hasAnnots(l));
  r = replaceAnnot(r, l[1].id, { id: 'x', type: 'text', text: 'bye' });
  assert.equal(r[1].annots[0].text, 'bye');
  r = removeAnnot(r, l[1].id, 'x');
  assert.equal(r[1].annots.length, 0);
});

test('annotations stay with their page through rotation', () => {
  const l = sourcePages(0, 1);
  const withA = addAnnot(l, l[0].id, { id: 'x' });
  assert.equal(rotate(withA, [l[0].id], 90)[0].annots[0].id, 'x');
});

test('arrow head sits at the tip, pointing back along the shaft', () => {
  const h = arrowHead({ x1: 0, y1: 0, x2: 100, y2: 0, width: 2 });
  assert.ok(close(h.left, [92, 4]) && close(h.right, [92, -4]));
  assert.ok(h.shaftEnd[0] < 100 && h.shaftEnd[0] > 92);
});

test('simplify keeps the ends and drops crowded points', () => {
  const pts = [[0, 0], [0.1, 0], [0.2, 0], [5, 0], [5.1, 0], [10, 0]];
  assert.deepEqual(simplify(pts, 1), [[0, 0], [5, 0], [10, 0]]);
});

test('text lines get one baseline each', () => {
  assert.deepEqual(textLines({ text: 'a\nb', size: 10 }).map((l) => l.y), [9, 21]);
});
