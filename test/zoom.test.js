import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitZoom, stepZoom, pageAt, CSS_PER_PDF_UNIT, PAGE_GAP, MAX_ZOOM } from '../src/zoom.js';

const A4 = [595, 842];

test('fit width fills the box width minus the gaps', () => {
  const z = fitZoom('width', ...A4, 1000, 600);
  assert.ok(Math.abs(A4[0] * CSS_PER_PDF_UNIT * z - (1000 - PAGE_GAP * 2)) < 0.01);
});

test('fit page keeps the whole page visible', () => {
  const z = fitZoom('page', ...A4, 1000, 600);
  assert.ok(A4[1] * CSS_PER_PDF_UNIT * z <= 600 - PAGE_GAP * 2 + 0.01);
  assert.ok(A4[0] * CSS_PER_PDF_UNIT * z <= 1000);
});

test('stepZoom moves to the next step, also from between steps', () => {
  assert.equal(stepZoom(1, 1), 1.1);
  assert.equal(stepZoom(1, -1), 0.9);
  assert.equal(stepZoom(1.05, 1), 1.1);
  assert.equal(stepZoom(1.05, -1), 1);
  assert.equal(stepZoom(MAX_ZOOM, 1), MAX_ZOOM);
  assert.equal(stepZoom(0.25, -1), 0.25);
});

test('pageAt finds the page under the reading line', () => {
  const tops = [12, 1012, 2012, 3012];
  assert.equal(pageAt(tops, 0, 800), 0);
  assert.equal(pageAt(tops, 900, 800), 1);
  assert.equal(pageAt(tops, 2900, 800), 3);
  assert.equal(pageAt(tops, 99999, 800), 3);
});
