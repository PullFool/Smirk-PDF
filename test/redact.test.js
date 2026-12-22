import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseContent, removeText, inside } from '../src/redact.js';
import { buildDocument } from '../src/save.js';
import { sourcePages } from '../src/pages.js';
import { addAnnot } from '../src/annots.js';
import { replacementFor } from '../src/textedit.js';

const ARIAL = 'C:/Windows/Fonts/arial.ttf';

test('content tokens: escapes, hex strings, arrays, inline images', () => {
  const ops = parseContent('BT /F1 12 Tf (a\\(b\\)\\101) Tj [<4142> -20 (C)] TJ ET BI /W 1 /H 1 ID \x00EI\xffx EI Q');
  assert.deepEqual(ops.map((o) => o.op), ['BT', 'Tf', 'Tj', 'TJ', 'ET', 'BI', 'ID', 'Q']);
  assert.equal(ops[2].args[0].v, 'a(b)A');
  assert.deepEqual(ops[3].args[0].v.map((t) => t.v), ['AB', -20, 'C']);
});

test('inside: convex polygon in either direction', () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.ok(inside(sq, [5, 5]));
  assert.ok(inside([...sq].reverse(), [5, 5]));
  assert.ok(!inside(sq, [11, 5]));
});

test('only the characters under the area go; later ones keep their place', () => {
  const font = { bytes: 1, width: () => 0.5 }; // every character 5pt wide at size 10
  const src = 'BT /F1 10 Tf 100 700 Td (abcdef) Tj ET';
  const area = [[109, 690], [121, 690], [121, 720], [109, 720]]; // over c, d (x 110..120)
  const { content, removed } = removeText(src, [area], () => font);
  assert.equal(removed, 2);
  assert.match(content, /\[<6162> -1000 <6566>\] TJ/);
});

test('unknown fonts are left alone', () => {
  const src = 'BT /F9 10 Tf 100 700 Td (abc) Tj ET';
  const area = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
  assert.deepEqual(removeText(src, [area], () => null), { content: src, removed: 0 });
});

test('q/Q restores the font along with the position', () => {
  const font = { bytes: 1, width: () => 0.5 };
  const fonts = { F1: font, F2: null };
  const src = 'BT /F1 10 Tf q /F2 10 Tf Q 100 700 Td (ab) Tj ET';
  const area = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
  assert.equal(removeText(src, [area], (n) => fonts[n]).removed, 2);
});

async function savedText(makeFont) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await makeFont(doc);
  const page = doc.addPage([595, 842]);
  page.drawText('Old words here', { x: 100, y: 700, size: 20, font });
  page.drawText('Keep this line', { x: 100, y: 650, size: 20, font });
  const bytes = await doc.save();

  const before = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const content = await (await before.getPage(1)).getTextContent();
  const item = content.items.find((i) => i.str === 'Old words here');
  // Cover just "Old words" (the first part of the line), as if the line had been split.
  const cut = { ...item, width: font.widthOfTextAtSize('Old words', 20) };
  const r = replacementFor(cut, content.styles[item.fontName], { id: 'r', font: { family: 'Arial' } });
  let l = sourcePages(0, 1);
  l = addAnnot(l, l[0].id, { ...r, text: 'New text' });
  const out = await buildDocument([{ bytes }], l, { fontBytes: existsSync(ARIAL) ? readFileSync(ARIAL) : null });
  const after = await pdfjs.getDocument({ data: out.slice(), verbosity: 0 }).promise;
  const items = (await (await after.getPage(1)).getTextContent()).items.filter((i) => i.str.trim());
  return { items, endX: item.transform[4] + item.width };
}

for (const [name, make] of [
  ['standard Helvetica (no widths in the file)', (doc) => doc.embedFont(StandardFonts.Helvetica)],
  ['embedded TrueType (two-byte codes)', (doc) => doc.embedFont(readFileSync(ARIAL), { subset: true })],
]) {
  test(`edit text really removes the old words: ${name}`, { skip: name.includes('TrueType') && !existsSync(ARIAL) }, async () => {
    const { items, endX } = await savedText(make);
    const all = items.map((i) => i.str).join('|');
    assert.ok(!/Old|words/.test(all), `old words gone: ${all}`);
    assert.ok(/New text/.test(all), all);
    assert.ok(/Keep this line/.test(all), `other lines untouched: ${all}`);
    const here = items.find((i) => i.str.includes('here'));
    assert.ok(here, all);
    assert.ok(Math.abs(here.transform[4] + here.width - endX) < 0.5, 'the rest of the line has not moved');
  });
}
