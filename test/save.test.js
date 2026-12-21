import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { buildDocument, buildExtract, NotEditableError, loadForWrite } from '../src/save.js';
import { sourcePages, rotate, remove, move, insertBlank, insertSource } from '../src/pages.js';

/** A PDF whose pages say "<label> <n>" and have distinct widths, so we can tell them apart. */
async function makePdf(label, n, { outline = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) {
    const page = doc.addPage([300 + i * 10, 500]);
    page.drawText(`${label} ${i}`, { x: 20, y: 450, size: 20, font });
  }
  doc.setTitle(`${label} title`);
  if (outline) doc.catalog.set(doc.context.obj('Outlines'), doc.context.obj({ Type: 'Outlines' }));
  return doc.save();
}
const widths = (doc) => doc.getPages().map((p) => p.getWidth());
const rots = (doc) => doc.getPages().map((p) => p.getRotation().angle);

test('rotate, delete and reorder pages of one file', async () => {
  const bytes = await makePdf('A', 4);
  let l = sourcePages(0, 4);
  l = rotate(l, [l[0].id], 90);
  l = remove(l, [l[2].id]);
  l = move(l, [l[3 - 1].id], 0); // A4 to the front
  const out = await PDFDocument.load(await buildDocument([{ bytes }], l));
  assert.deepEqual(widths(out), [340, 310, 320]);
  assert.deepEqual(rots(out), [0, 90, 0]);
  assert.equal(out.getTitle(), 'A title', 'document info kept');
});

test('rotation adds to a page that is already rotated', async () => {
  const src = await PDFDocument.load(await makePdf('A', 1));
  src.getPage(0).setRotation(degrees(90));
  const bytes = await src.save();
  const l = rotate(sourcePages(0, 1), [], 0);
  const out = await PDFDocument.load(await buildDocument([{ bytes }], rotate(l, [l[0].id], 270)));
  assert.deepEqual(rots(out), [0]);
});

test('merge another file and a blank page', async () => {
  const a = await makePdf('A', 2);
  const b = await makePdf('B', 3);
  let l = sourcePages(0, 2);
  l = insertSource(l, 0, 1, 3);
  l = insertBlank(l, l.length - 1, { w: 111, h: 222 });
  const out = await PDFDocument.load(await buildDocument([{ bytes: a }, { bytes: b }], l));
  assert.deepEqual(widths(out), [310, 310, 320, 330, 320, 111]);
});

test('the base file keeps its outline', async () => {
  const bytes = await makePdf('A', 2, { outline: true });
  const l = sourcePages(0, 2);
  const out = await PDFDocument.load(await buildDocument([{ bytes }], [l[1], l[0]]));
  assert.ok(out.catalog.get(out.context.obj('Outlines')), 'outline still there');
});

test('extract makes a new file with only the chosen pages', async () => {
  const bytes = await makePdf('A', 5);
  const l = sourcePages(0, 5);
  const out = await PDFDocument.load(await buildExtract([{ bytes }], [l[1], rotate([l[3]], [l[3].id], 90)[0]]));
  assert.deepEqual(widths(out), [320, 340]);
  assert.deepEqual(rots(out), [0, 90]);
  assert.notEqual(out.getTitle(), 'A title', 'a fresh document, not a copy of the source info');
});

test('a password-protected file is reported as not editable', async () => {
  // Minimal stand-in: pdf-lib refuses files whose trailer has /Encrypt.
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: 'Standard' });
  const bytes = await doc.save();
  await assert.rejects(loadForWrite(bytes), NotEditableError);
});
