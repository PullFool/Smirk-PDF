import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, whatToShow } from '../src/tour/schedule.js';

const CH = [{ id: 'open', since: '0.1.0' }, { id: 'rotate', since: '0.1.0' }, { id: 'stamp', since: '0.2.0' }, { id: 'ocr', since: '0.3.0' }];

test('compareVersions', () => {
  assert.equal(compareVersions('0.1.0', '0.1.0'), 0);
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(compareVersions('1.0', '1.0.1'), -1);
});

test('first run: the whole tour', () => {
  assert.deepEqual(whatToShow(CH, null, '0.3.0'), { mode: 'tour', chapters: CH });
});

test('after an update: only chapters newer than what was seen', () => {
  assert.deepEqual(whatToShow(CH, '0.1.0', '0.3.0').chapters.map((c) => c.id), ['stamp', 'ocr']);
  assert.equal(whatToShow(CH, '0.1.0', '0.3.0').mode, 'new');
  assert.deepEqual(whatToShow(CH, '0.2.0', '0.3.0').chapters.map((c) => c.id), ['ocr']);
});

test('nothing new, same version, or an older app: nothing', () => {
  assert.equal(whatToShow(CH, '0.3.0', '0.3.0'), null);
  assert.equal(whatToShow(CH, '0.3.0', '0.2.0'), null);
  assert.equal(whatToShow([{ id: 'a', since: '0.1.0' }], '0.1.0', '0.1.1'), null, 'an update without new chapters');
});
