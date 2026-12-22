// Saving annotations: open the result with pdf.js (what the app itself uses to show
// PDFs) and check that the text lands where it was placed and reads upright.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PDFDocument, degrees, PDFName, concatTransformationMatrix } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildDocument } from '../src/save.js';
import { sourcePages } from '../src/pages.js';
import { addAnnot, TEXT_BASELINE } from '../src/annots.js';

const ARIAL = 'C:/Windows/Fonts/arial.ttf';
const fontBytes = existsSync(ARIAL) ? readFileSync(ARIAL) : null;
const A4 = [595, 842];

async function blankPdf(setup) {
  const doc = await PDFDocument.create();
  const page = doc.addPage(A4);
  setup?.(page, doc);
  return doc.save();
}

/** Saves one page with the given annotations, returns pdf.js's view of it. */
async function saveWith(bytes, annots, { rot = 0 } = {}) {
  let l = sourcePages(0, 1).map((e) => ({ ...e, rot }));
  for (const a of annots) l = addAnnot(l, l[0].id, a);
  const out = await buildDocument([{ bytes }], l, { fontBytes });
  const pdf = await pdfjs.getDocument({ data: out.slice(), useSystemFonts: false, isEvalSupported: false, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  return { out, page, viewport: page.getViewport({ scale: 1 }) };
}

/** Where a text item starts and which way it runs, as seen on screen. */
async function textOnScreen(page, viewport, str) {
  const { items } = await page.getTextContent();
  const it = items.find((i) => i.str.includes(str));
  assert.ok(it, `text "${str}" found in ${JSON.stringify(items.map((i) => i.str))}`);
  const [a, b, c, d, e, f] = pdfjs.Util.transform(viewport.transform, it.transform);
  return { a, b, c, d, x: e, y: f };
}

const text = (over) => ({ id: 't', type: 'text', x: 100, y: 700, rot: 0, size: 20, color: '#112233', text: 'Hello', ...over });

test('text lands at the spot it was placed, upright', async () => {
  const { page, viewport } = await saveWith(await blankPdf(), [text()]);
  const t = await textOnScreen(page, viewport, 'Hello');
  // Top-left corner (100, 700) is screen (100, 142); the baseline is 0.9 × size below it.
  assert.ok(Math.abs(t.x - 100) < 0.5 && Math.abs(t.y - (142 + 20 * TEXT_BASELINE)) < 0.5, `at ${t.x},${t.y}`);
  assert.ok(t.a > 0 && Math.abs(t.b) < 1e-6 && Math.abs(t.c) < 1e-6, 'reads left to right, not turned');
});

for (const turn of [90, 180, 270]) {
  test(`text placed on a page turned ${turn}° still reads upright`, async () => {
    const bytes = await blankPdf((p) => p.setRotation(degrees(turn)));
    const { page, viewport } = await saveWith(bytes, [text({ rot: turn })]);
    const t = await textOnScreen(page, viewport, 'Hello');
    assert.ok(t.a > 0 && Math.abs(t.b) < 1e-6 && Math.abs(t.c) < 1e-6, `upright on screen: ${JSON.stringify(t)}`);
    const [ox, oy] = viewport.convertToViewportPoint(100, 700);
    assert.ok(Math.abs(t.x - ox) < 0.5 && Math.abs(t.y - (oy + 20 * TEXT_BASELINE)) < 0.5, `placed at its corner: ${t.x},${t.y} vs ${ox},${oy}`);
  });
}

test('an extra turn from the page tools also keeps the text upright', async () => {
  const { page, viewport } = await saveWith(await blankPdf(), [text({ rot: 90 })], { rot: 90 });
  const t = await textOnScreen(page, viewport, 'Hello');
  assert.ok(t.a > 0 && Math.abs(t.b) < 1e-6, JSON.stringify(t));
});

test('page content that leaves a scale behind does not move the text', async () => {
  // Content that scales by 2 and never restores it (seen in real-world PDFs).
  const bytes = await blankPdf((p) => p.pushOperators(concatTransformationMatrix(2, 0, 0, 2, 0, 0)));
  const { page, viewport } = await saveWith(bytes, [text()]);
  const t = await textOnScreen(page, viewport, 'Hello');
  assert.ok(Math.abs(t.x - 100) < 0.5, `x ${t.x}`);
  assert.ok(Math.abs(t.a - 20) < 0.5, `font not doubled: ${t.a}`);
});

test('multi-line text and characters beyond Western ones (₱, ñ) are kept', { skip: !fontBytes && 'needs Arial' }, async () => {
  const { page } = await saveWith(await blankPdf(), [text({ text: 'Total: ₱1,500\nSeñor' })]);
  const all = (await page.getTextContent()).items.map((i) => i.str).join('|');
  assert.match(all, /₱1,500/);
  assert.match(all, /Señor/);
});

test('signature image, highlight, box, ink and arrow are drawn', async () => {
  // 1×1 PNG.
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const { out, page } = await saveWith(await blankPdf(), [
    { id: 'i', type: 'image', x: 50, y: 300, rot: 0, w: 100, h: 50, src: png },
    { id: 'h', type: 'highlight', x1: 50, y1: 500, x2: 250, y2: 520, color: '#ffd400' },
    { id: 'r', type: 'rect', x1: 60, y1: 400, x2: 160, y2: 450, color: '#e02424', width: 2 },
    { id: 'k', type: 'ink', points: [[10, 10], [20, 30], [40, 35]], color: '#1a56db', width: 3 },
    { id: 'a', type: 'arrow', x1: 300, y1: 300, x2: 400, y2: 350, color: '#111111', width: 2 },
  ]);
  const ops = await page.getOperatorList();
  const { OPS } = pdfjs;
  assert.ok(ops.fnArray.includes(OPS.paintImageXObject), 'image painted');
  const doc = await PDFDocument.load(out);
  const resources = doc.getPage(0).node.Resources();
  assert.ok(resources.get(PDFName.of('ExtGState')), 'highlight transparency set up');
  assert.ok(ops.fnArray.filter((f) => f === OPS.constructPath).length >= 4, 'paths for box, highlight, ink, arrow');
});

// ---- chosen fonts ----
const WIN = 'C:/Windows/Fonts/';
const haveFonts = ['timesbd.ttf', 'georgia.ttf'].every((f) => existsSync(WIN + f)) && fontBytes;
const fontFor = ({ family, bold }) => {
  const file = { 'Times New Roman': bold ? 'timesbd.ttf' : 'times.ttf', Georgia: 'georgia.ttf' }[family];
  return file ? { key: file, bytes: readFileSync(WIN + file) } : null;
};
async function fontsUsed(annots) {
  const bytes = await blankPdf();
  let l = sourcePages(0, 1);
  for (const a of annots) l = addAnnot(l, l[0].id, a);
  const out = await buildDocument([{ bytes }], l, { fontBytes, fontFor });
  const doc = await PDFDocument.load(out);
  const fonts = doc.getPage(0).node.Resources().lookup(PDFName.of('Font'));
  return [...new Set(fonts.keys().map((k) => fonts.lookup(k).lookup(PDFName.of('BaseFont')).toString()))];
}

test('text keeps the font it was given, once per font', { skip: !haveFonts && 'needs Windows fonts' }, async () => {
  const used = await fontsUsed([
    text({ id: 'a', text: 'Bold title', font: { family: 'Times New Roman', bold: true, italic: false } }),
    text({ id: 'b', text: 'Again', font: { family: 'Times New Roman', bold: true, italic: false } }),
    text({ id: 'c', text: 'Plain' }),
  ]);
  assert.equal(used.length, 2, used.join());
  assert.ok(used.some((n) => /TimesNewRoman.*Bold/.test(n)), used.join());
  assert.ok(used.some((n) => /Arial/.test(n)), used.join());
});

test('a font without ₱ falls back to the default for that text only', { skip: !haveFonts && 'needs Windows fonts' }, async () => {
  const used = await fontsUsed([
    text({ id: 'a', text: 'Total ₱500', font: { family: 'Georgia', bold: false, italic: false } }),
    text({ id: 'b', text: 'Total 500', font: { family: 'Georgia', bold: false, italic: false } }),
  ]);
  assert.ok(used.some((n) => /Georgia/.test(n)), `Georgia used where it can: ${used}`);
  assert.ok(used.some((n) => /Arial/.test(n)), `Arial for the ₱ text: ${used}`);
});

test('underline: a line under each line of text', async () => {
  const plain = await saveWith(await blankPdf(), [text({ text: 'Under' })]);
  const under = await saveWith(await blankPdf(), [text({ text: 'Under\nlined', font: { family: 'Arial', underline: true } })]);
  const paths = async (p) => (await p.page.getOperatorList()).fnArray.filter((f) => f === pdfjs.OPS.constructPath).length;
  assert.equal(await paths(plain), 0);
  assert.equal(await paths(under), 2, 'one line per text line');
});

test('edit text: the cover is drawn under the new words; deleting all words leaves the cover', async () => {
  const { replacementFor } = await import('../src/textedit.js');
  const page = await blankPdf((p) => p.drawText('Old words', { x: 100, y: 700, size: 20 }));
  const item = { str: 'Old words', transform: [20, 0, 0, 20, 100, 700], width: 90, fontName: 'f' };
  const r = replacementFor(item, { ascent: 0.9, descent: -0.2 }, { id: 'r', font: { family: 'Arial' }, cover: '#fefefe' });
  const edited = await saveWith(page, [{ ...r, text: 'New words' }]);
  const strs = (await edited.page.getTextContent()).items.map((i) => i.str);
  assert.ok(strs.includes('New words'), JSON.stringify(strs));
  const ops = (await edited.page.getOperatorList()).fnArray;
  const fill = ops.indexOf(pdfjs.OPS.fill);
  const lastText = ops.lastIndexOf(pdfjs.OPS.showText);
  assert.ok(fill >= 0 && fill < lastText, 'cover painted before the new text');
  assert.ok(!strs.some((t) => /Old/.test(t)), 'the old words are taken out of the page');
  const at = await textOnScreen(edited.page, edited.viewport, 'New words');
  assert.ok(Math.abs(at.x - 100) < 0.5 && Math.abs(at.y - (842 - 700)) < 0.5, 'same baseline as the old text');

  const deleted = await saveWith(page, [{ ...r, text: '' }]);
  const dops = (await deleted.page.getOperatorList()).fnArray;
  assert.ok(dops.includes(pdfjs.OPS.fill), 'cover still drawn');
});

test('JPEG pictures stay JPEG in the file', async () => {
  // Smallest valid baseline JPEG (1x1 grey).
  const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  const { out } = await saveWith(await blankPdf(), [{ id: 'i', type: 'image', x: 50, y: 500, rot: 0, w: 40, h: 40, src: jpg }]);
  assert.ok(Buffer.from(out).includes('/DCTDecode'), 'embedded as JPEG');
});
