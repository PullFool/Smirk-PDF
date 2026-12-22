import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dominantColor, guessFont, hitItem, inkColor, itemBox, replacementFor } from '../src/textedit.js';
import { localToPdf, TEXT_BASELINE } from '../src/annots.js';

const STYLES = { f1: { ascent: 0.9, descent: -0.2 } };
// "Hello" at (100, 700), 20 pt, 50 wide; "World" turned 90° (running up the page).
const ITEMS = [
  { str: 'Hello', transform: [20, 0, 0, 20, 100, 700], width: 50, fontName: 'f1' },
  { str: 'World', transform: [0, 20, -20, 0, 300, 300], width: 60, fontName: 'f1' },
  { str: ' ', transform: [20, 0, 0, 20, 400, 700], width: 5, fontName: 'f1' },
];
const close = (a, b, eps = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < eps);

test('itemBox: size, direction, ascent', () => {
  const b = itemBox(ITEMS[0], STYLES.f1);
  assert.equal(b.size, 20);
  assert.deepEqual(b.dir, [1, 0]);
  assert.equal(b.ascent, 18);
  assert.equal(b.descent, -4);
  assert.equal(itemBox(ITEMS[1], STYLES.f1).angle, 90);
});

test('hitItem finds the line under the point, also turned text; blanks ignored', () => {
  assert.equal(hitItem(ITEMS, STYLES, [120, 705]), 0);
  assert.equal(hitItem(ITEMS, STYLES, [160, 705]), -1, 'past the end');
  assert.equal(hitItem(ITEMS, STYLES, [120, 730]), -1, 'above the letters');
  assert.equal(hitItem(ITEMS, STYLES, [292, 330]), 1, 'turned: along the text is up the page');
  assert.equal(hitItem(ITEMS, STYLES, [401, 705]), -1, 'a space is not a target');
});

test('the replacement sits on the same baseline, and its cover hides the old letters', () => {
  const r = replacementFor(ITEMS[0], STYLES.f1, { id: 'r', font: { family: 'Arial' } });
  assert.equal(r.text, 'Hello');
  assert.equal(r.size, 20);
  assert.equal(r.rot, 0);
  assert.ok(close(localToPdf(r, 0, TEXT_BASELINE * r.size), [100, 700]), 'baseline start');
  const [x0, yTop] = localToPdf(r, r.cover.x0, r.cover.y0);
  const [x1, yBottom] = localToPdf(r, r.cover.x1, r.cover.y1);
  assert.ok(x0 <= 100 && x1 >= 150, 'covers the width');
  assert.ok(yTop >= 718 && yBottom <= 696, `covers ascent and descent (${yTop}, ${yBottom})`);

  const turned = replacementFor(ITEMS[1], STYLES.f1, { id: 't', font: { family: 'Arial' } });
  assert.equal(turned.rot, 90);
  assert.ok(close(localToPdf(turned, 0, TEXT_BASELINE * turned.size), [300, 300]), 'turned baseline start');
});

const INSTALLED = [
  { family: 'Arial', files: { regular: 'a', bold: 'ab', italic: 'ai', boldItalic: 'abi' } },
  { family: 'Times New Roman', files: { regular: 't', bold: 'tb', italic: 'ti', boldItalic: 'tbi' } },
  { family: 'Courier New', files: { regular: 'c' } },
  { family: 'Book Antiqua', files: { regular: 'b' } },
];

test('guessFont maps PDF font names to installed fonts', () => {
  assert.deepEqual(guessFont('ABCDEF+TimesNewRomanPS-BoldMT', 'serif', INSTALLED), { family: 'Times New Roman', bold: true, italic: false, underline: false });
  assert.deepEqual(guessFont('Helvetica-Oblique', 'sans-serif', INSTALLED), { family: 'Arial', bold: false, italic: true, underline: false });
  assert.equal(guessFont('BookAntiqua', 'serif', INSTALLED).family, 'Book Antiqua', 'by squashed name');
  assert.equal(guessFont('', 'serif', INSTALLED).family, 'Times New Roman', 'generic serif');
  assert.equal(guessFont('Calibri', 'sans-serif', INSTALLED).family, 'Arial', 'not installed: Arial');
  assert.deepEqual(guessFont('CourierNew-Bold', 'monospace', INSTALLED), { family: 'Courier New', bold: false, italic: false, underline: false }, 'no bold file: plain');
});

test('dominantColor: the paper colour wins over a few letter pixels', () => {
  const paper = Array(20).fill([250, 248, 240]);
  const ink = Array(5).fill([10, 10, 10]);
  assert.equal(dominantColor([...ink, ...paper]), '#faf8f0');
  assert.equal(dominantColor([]), '#ffffff');
});

test('inkColor: letter cores, not tinted smoothed edges', () => {
  const paper = Array(30).fill([255, 255, 255]);
  const edges = [...Array(12).fill([174, 102, 26]), ...Array(8).fill([60, 120, 200])]; // subpixel fringes
  const cores = Array(4).fill([26, 26, 26]);
  assert.equal(inkColor([...paper, ...edges, ...cores], '#ffffff'), '#1a1a1a');
  assert.equal(inkColor(paper, '#ffffff'), '#000000', 'nothing found: black');
  assert.equal(inkColor([[20, 40, 160], [20, 40, 160], [200, 210, 240]], '#ffffff'), '#1428a0', 'blue text stays blue');
});
