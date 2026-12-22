import { test } from 'node:test';
import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import { embeddingRestricted, fontFile, parseFontList } from '../src/fonts.js';

const REG = [
  ['Arial (TrueType)', 'arial.ttf'],
  ['Arial Black (TrueType)', 'ariblk.ttf'],
  ['Arial Bold (TrueType)', 'arialbd.ttf'],
  ['Arial Bold Italic (TrueType)', 'arialbi.ttf'],
  ['Arial Italic (TrueType)', 'ariali.ttf'],
  ['Cambria & Cambria Math (TrueType)', 'cambria.ttc'],
  ['Cambria Bold (TrueType)', 'cambriab.ttf'],
  ['Modern (All res)', 'modern.fon'],
  ['Segoe UI Semibold Italic (TrueType)', 'seguisbi.ttf'],
  ['Segoe UI Semibold (TrueType)', 'seguisb.ttf'],
  ['Source Sans Pro Regular (OpenType)', 'SourceSansPro-Regular.otf'],
  ['Helvetica (TrueType)', 'C:\\Users\\me\\AppData\\Local\\Microsoft\\Windows\\Fonts\\Helvetica.ttf'],
  ['Ñandú Script (TrueType)', 'nandu.ttf'],
];
const list = parseFontList(REG, 'C:\\Windows\\Fonts', win32.join);
const fam = (n) => list.find((x) => x.family === n);

test('groups styles into families, paths resolved', () => {
  assert.deepEqual(fam('Arial').files, {
    regular: 'C:\\Windows\\Fonts\\arial.ttf', bold: 'C:\\Windows\\Fonts\\arialbd.ttf',
    italic: 'C:\\Windows\\Fonts\\ariali.ttf', boldItalic: 'C:\\Windows\\Fonts\\arialbi.ttf',
  });
  assert.ok(fam('Arial Black'), 'a weight in the name is its own family');
  assert.equal(fam('Segoe UI Semibold').files.italic, 'C:\\Windows\\Fonts\\seguisbi.ttf');
  assert.equal(fam('Source Sans Pro').files.regular, 'C:\\Windows\\Fonts\\SourceSansPro-Regular.otf');
  assert.equal(fam('Helvetica').files.regular, 'C:\\Users\\me\\AppData\\Local\\Microsoft\\Windows\\Fonts\\Helvetica.ttf', 'per-user font keeps its path');
  assert.ok(fam('Ñandú Script'), 'names beyond English');
});

test('collections, bitmap fonts and families without a regular file are left out', () => {
  assert.equal(fam('Cambria'), undefined);
  assert.equal(fam('Modern'), undefined);
  assert.deepEqual(list.map((x) => x.family), [...list.map((x) => x.family)].sort((a, b) => a.localeCompare(b)));
});

test('fontFile picks the style, or null when missing', () => {
  assert.equal(fontFile(list, 'Arial', true, true), 'C:\\Windows\\Fonts\\arialbi.ttf');
  assert.equal(fontFile(list, 'Arial Black', true, false), null);
  assert.equal(fontFile(list, 'Nope', false, false), null);
});

test('embedding permission', () => {
  assert.equal(embeddingRestricted(0x0002), true);
  assert.equal(embeddingRestricted(0x0000), false, 'installable');
  assert.equal(embeddingRestricted(0x0008), false, 'editable');
  assert.equal(embeddingRestricted(0x0004), false, 'preview & print');
  assert.equal(embeddingRestricted({ noEmbedding: true, viewOnly: false, editable: false }), true, 'fontkit flags');
  assert.equal(embeddingRestricted({ noEmbedding: false, viewOnly: false, editable: true }), false);
  assert.equal(embeddingRestricted(undefined), false);
});
