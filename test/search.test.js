import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageText, findInText, piecesForItem } from '../src/search.js';

test('pageText joins items and remembers where each starts', () => {
  const { text, starts } = pageText([{ str: 'Annual', hasEOL: true }, { str: 'Report 2026' }, { str: '' }]);
  assert.equal(text, 'Annual Report 2026');
  assert.deepEqual(starts, [0, 7, 18]);
});

test('findInText is case-insensitive and finds every match', () => {
  assert.deepEqual(findInText('Cat cat CAT', 'cat'), [[0, 3], [4, 7], [8, 11]]);
  assert.deepEqual(findInText('nothing here', 'cat'), []);
  assert.deepEqual(findInText('abc', '   '), []);
});

test('findInText treats regex characters literally and any whitespace as a space', () => {
  assert.deepEqual(findInText('cost (USD) $5.00', '(usd)'), [[5, 10]]);
  assert.deepEqual(findInText('total: $5.00', '$5.00'), [[7, 12]]);
  assert.deepEqual(findInText('annual  report', 'annual report'), [[0, 14]]);
});

test('a phrase that wraps onto the next line is found', () => {
  const { text } = pageText([{ str: 'the annual', hasEOL: true }, { str: 'report' }]);
  assert.deepEqual(findInText(text, 'annual report'), [[4, 17]]);
});

test('piecesForItem splits a match that spans two items', () => {
  const matches = [{ start: 4, end: 17, id: 0 }];
  assert.deepEqual(piecesForItem(0, 10, matches), [{ from: 4, to: 10, id: 0 }]); // "annual"
  assert.deepEqual(piecesForItem(11, 6, matches), [{ from: 0, to: 6, id: 0 }]); // "report"
  assert.deepEqual(piecesForItem(20, 3, matches), []);
});
