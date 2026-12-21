import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Viewport } from '../src/viewport.js';

const close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

test('matches pdf.js for every rotation, with an offset crop box', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 600]);
  page.setCropBox(20, 30, 300, 500);
  page.setRotation(degrees(90));
  const pdf = await pdfjs.getDocument({ data: await doc.save() }).promise;
  const p = await pdf.getPage(1);
  for (const extra of [0, 90, 180, 270]) {
    const ref = p.getViewport({ scale: 1.7, rotation: p.rotate + extra });
    const mine = new Viewport({ viewBox: p.view, scale: 1.7, rotation: p.rotate + extra, userUnit: p.userUnit });
    assert.ok(close(mine.transform, ref.transform), `transform at +${extra}`);
    assert.equal(mine.width, ref.width);
    assert.equal(mine.height, ref.height);
    const px = mine.convertToViewportPoint(100, 200);
    assert.ok(close(px, ref.convertToViewportPoint(100, 200)));
    assert.ok(close(mine.convertToPdfPoint(...px), [100, 200]), 'round trip');
  }
  await pdf.destroy();
});
