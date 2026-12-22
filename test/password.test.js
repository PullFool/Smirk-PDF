import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument as CryptDocument, StandardFonts } from '@cantoo/pdf-lib';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildDocument, buildExtract, NotEditableError } from '../src/save.js';
import { sourcePages } from '../src/pages.js';
import { addAnnot } from '../src/annots.js';

async function protectedPdf(words, security) {
  const d = await CryptDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  for (const w of words) d.addPage([595, 842]).drawText(w, { x: 72, y: 700, size: 24, font: f });
  if (security) d.encrypt(security);
  return d.save();
}

/** All page text, opened with the password (or without, when none is given). */
async function read(bytes, password) {
  const d = await pdfjs.getDocument({ data: bytes.slice(), password, verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map((t) => t.str).join(''));
  return out;
}
const needsPassword = async (bytes) => assert.rejects(read(bytes), { name: 'PasswordException' }, 'cannot be opened without the password');

const note = { id: 'n', type: 'text', x: 72, y: 600, rot: 0, size: 18, color: '#000000', text: 'Signed' };
const withNote = (count) => { let l = sourcePages(0, count); l = addAnnot(l, l[0].id, note); return l; };

for (const [name, security] of [
  ['AES-256', { userPassword: 'abc123', ownerPassword: 'owner!' }],
  ['AES-128', { userPassword: 'abc123', ownerPassword: 'owner!', algorithm: 'AES-128' }],
  ['RC4-128 (older files)', { userPassword: 'abc123', ownerPassword: 'owner!', algorithm: 'RC4-128', allowWeakCryptography: true }],
]) {
  test(`a password-protected PDF (${name}) is saved with its changes and still needs the password`, async () => {
    const bytes = await protectedPdf(['Secret statement'], security);
    const out = await buildDocument([{ bytes, password: 'abc123' }], withNote(1));
    await needsPassword(out);
    assert.deepEqual(await read(out, 'abc123'), ['Secret statementSigned']);
  });
}

test('without the right password it cannot be saved', async () => {
  const bytes = await protectedPdf(['Secret'], { userPassword: 'abc123', ownerPassword: 'o' });
  await assert.rejects(buildDocument([{ bytes, password: 'wrong' }], withNote(1)), NotEditableError);
  await assert.rejects(buildDocument([{ bytes }], withNote(1)), NotEditableError);
});

test('a file that only restricts changes (opens without a password) saves without one', async () => {
  const bytes = await protectedPdf(['Open to all'], { userPassword: '', ownerPassword: 'owner!', permissions: { modifying: false } });
  const out = await buildDocument([{ bytes }], withNote(1));
  assert.deepEqual(await read(out), ['Open to allSigned']);
  await PDFDocument.load(out); // plain: the ordinary library reads it
});

test('printing gets the document without the password', async () => {
  const bytes = await protectedPdf(['Secret'], { userPassword: 'abc123', ownerPassword: 'o' });
  const out = await buildDocument([{ bytes, password: 'abc123' }], withNote(1), { keepPassword: false });
  assert.deepEqual(await read(out), ['SecretSigned']);
});

test('pages taken out of, or merged in from, a protected file stay protected', async () => {
  const locked = await protectedPdf(['Secret A', 'Secret B'], { userPassword: 'abc123', ownerPassword: 'o' });
  const extracted = await buildExtract([{ bytes: locked, password: 'abc123' }], sourcePages(0, 2).slice(1));
  await needsPassword(extracted);
  assert.deepEqual(await read(extracted, 'abc123'), ['Secret B']);

  const plain = await protectedPdf(['Public']);
  const merged = await buildDocument([{ bytes: plain }, { bytes: locked, password: 'abc123' }], [...sourcePages(0, 1), ...sourcePages(1, 2)]);
  await needsPassword(merged);
  assert.deepEqual(await read(merged, 'abc123'), ['Public', 'Secret A', 'Secret B']);
});
