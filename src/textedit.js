// "Edit text": the PDF's own text cannot be rewritten in place, so a clicked line is
// covered with a box in the background colour and replaced by a text mark with the same
// words, size and (as near as we can tell) font. The words under the cover stay in the
// file, so this is not a way to hide information. Pure functions, tested in node.
import { TEXT_BASELINE } from './annots.js';
import { fontFile } from './fonts.js';

const DEFAULT_ASCENT = 0.8;
const DEFAULT_DESCENT = -0.2;

/**
 * Where a pdf.js text item sits, in PDF space.
 * @param item  from page.getTextContent(): { str, transform, width, fontName }
 * @param style content.styles[item.fontName]: { ascent, descent }
 */
export function itemBox(item, style) {
  const [a, b, c, d, e, f] = item.transform;
  const size = Math.hypot(c, d) || Math.hypot(a, b);
  const len = Math.hypot(a, b) || 1;
  const dir = [a / len, b / len];
  return {
    origin: [e, f],                 // start of the baseline
    dir,                            // along the text
    up: [-dir[1], dir[0]],          // towards the tops of the letters
    angle: (Math.atan2(dir[1], dir[0]) * 180) / Math.PI,
    size,
    width: item.width,
    ascent: (style?.ascent || DEFAULT_ASCENT) * size,
    descent: (style?.descent || DEFAULT_DESCENT) * size, // negative: below the baseline
  };
}

/** The four corners of an item, in PDF space (for showing which line will be edited). */
export function itemCorners(box) {
  const at = (along, up) => [
    box.origin[0] + box.dir[0] * along + box.up[0] * up,
    box.origin[1] + box.dir[1] * along + box.up[1] * up,
  ];
  return [at(0, box.descent), at(box.width, box.descent), at(box.width, box.ascent), at(0, box.ascent)];
}

/** Index of the text item under PDF point p (the smallest one if several), or -1. */
export function hitItem(items, styles, [px, py], slack = 1) {
  let best = -1;
  let bestArea = Infinity;
  items.forEach((item, i) => {
    if (!item.str?.trim() || !(item.width > 0)) return;
    const box = itemBox(item, styles?.[item.fontName]);
    const rx = px - box.origin[0], ry = py - box.origin[1];
    const along = rx * box.dir[0] + ry * box.dir[1];
    const up = rx * box.up[0] + ry * box.up[1];
    if (along < -slack || along > box.width + slack || up < box.descent - slack || up > box.ascent + slack) return;
    const area = box.width * (box.ascent - box.descent);
    if (area < bestArea) { best = i; bestArea = area; }
  });
  return best;
}

const FAMILIES = [
  [/times/i, 'Times New Roman'], [/arial|helvetica/i, 'Arial'], [/courier/i, 'Courier New'],
  [/calibri/i, 'Calibri'], [/cambria/i, 'Cambria'], [/georgia/i, 'Georgia'], [/verdana/i, 'Verdana'],
  [/tahoma/i, 'Tahoma'], [/trebuchet/i, 'Trebuchet MS'], [/segoe\s*ui/i, 'Segoe UI'], [/garamond/i, 'Garamond'],
  [/century\s*gothic/i, 'Century Gothic'], [/book\s*antiqua/i, 'Book Antiqua'], [/candara/i, 'Candara'],
];
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The installed font closest to the one a PDF used.
 * @param pdfName  the font's name in the PDF ("ABCDEF+TimesNewRomanPS-BoldMT"), may be ''
 * @param generic  pdf.js's guess: 'serif' | 'sans-serif' | 'monospace'
 * @param installed fonts.js list
 */
export function guessFont(pdfName, generic, installed) {
  const name = String(pdfName || '').replace(/^[A-Z]{6}\+/, '');
  const bold = /bold|black|heavy|semibold|demi/i.test(name);
  const italic = /italic|oblique/i.test(name);
  const base = name.split(/[-,]/)[0].replace(/(PSMT|PS|MT)$/, '');
  let family = FAMILIES.find(([re]) => re.test(name))?.[1];
  if (!family && base) family = installed.find((f) => squash(f.family) === squash(base))?.family;
  if (!family) family = generic === 'serif' ? 'Times New Roman' : generic === 'monospace' ? 'Courier New' : 'Arial';
  if (!installed.some((f) => f.family === family)) family = 'Arial';
  // Only styles the family really has, so the saved PDF looks like the screen.
  const has = (b, i) => !!fontFile(installed, family, b, i);
  let b = bold, i = italic;
  if (!has(b, i)) {
    if (has(b, false)) i = false;
    else if (has(false, i)) b = false;
    else { b = false; i = false; }
  }
  return { family, bold: b, italic: i, underline: false };
}

/**
 * The text mark that replaces an item: same words and size, on the same baseline, with a
 * cover over the original. Its frame turns with the text, so slanted lines work too.
 */
export function replacementFor(item, style, { id, font, color = '#000000', cover = '#ffffff' }) {
  const box = itemBox(item, style);
  const top = TEXT_BASELINE * box.size; // our text puts its first baseline this far below the top
  const pad = Math.max(0.6, box.size * 0.06);
  return {
    id,
    type: 'text',
    x: box.origin[0] + box.up[0] * top,
    y: box.origin[1] + box.up[1] * top,
    rot: Math.round(box.angle * 100) / 100,
    size: Math.round(box.size * 10) / 10,
    color,
    font,
    text: item.str,
    // In the mark's own frame (right, down from its top-left corner).
    cover: { x0: -pad, y0: top - box.ascent - pad, x1: box.width + pad, y1: top - box.descent + pad, color: cover },
  };
}

/** The most common colour among RGB samples (to match the paper under the text), as hex. */
export function dominantColor(samples) {
  const counts = new Map();
  for (const [r, g, b] of samples) {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); // close shades count together
    const c = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++; c.r += r; c.g += g; c.b += b;
    counts.set(key, c);
  }
  let best = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  if (!best) return '#ffffff';
  const hex = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}

/**
 * The text's colour from pixels inside a line: the cores of the letters, i.e. the pixels
 * least like the paper. (Edges are blends with the paper, and with subpixel smoothing they
 * are even tinted orange or blue, so the most common colour would be wrong.)
 */
export function inkColor(samples, paperHex) {
  const p = [1, 3, 5].map((i) => parseInt(paperHex.slice(i, i + 2), 16));
  const dist = ([r, g, b]) => Math.abs(r - p[0]) + Math.abs(g - p[1]) + Math.abs(b - p[2]);
  const ink = samples.filter((c) => dist(c) > 120).sort((a, b) => dist(b) - dist(a));
  if (!ink.length) return '#000000';
  const far = dist(ink[0]);
  const top = ink.filter((c) => dist(c) >= far - 45); // only pixels nearly as strong as the strongest
  const avg = (i) => Math.round(top.reduce((sum, c) => sum + c[i], 0) / top.length).toString(16).padStart(2, '0');
  return `#${avg(0)}${avg(1)}${avg(2)}`;
}
