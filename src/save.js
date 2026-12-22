// Writing the edited page list out as a PDF, with pdf-lib.
import {
  PDFDocument, degrees, EncryptedPDFError, rgb, pushGraphicsState, popGraphicsState, StandardFonts, BlendMode, LineCapStyle,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
// pdf-lib cannot read or write password-protected PDFs; this fork (same API) can. It is used
// only at the edges: to unlock a source before editing, and to lock the result again.
import { PDFDocument as CryptDocument, PDFDict as CryptDict, PDFName as CryptName, PDFRawStream as CryptStream, PDFInvalidObject as CryptRaw } from '@cantoo/pdf-lib';
import { embeddingRestricted } from './fonts.js';
import { norm } from './pages.js';
import { removeTextFromPage } from './redact.js';
import { localToPdf, textLines, arrowHead, UNDERLINE_OFFSET, UNDERLINE_THICKNESS } from './annots.js';

export const HIGHLIGHT_OPACITY = 0.35;

export class NotEditableError extends Error {}

const isEncryptedError = (e) => e instanceof EncryptedPDFError || /encrypt/i.test(e?.message);

/**
 * A password-protected PDF as plain bytes, using the password it was opened with ('' for
 * files that only restrict changes and open without one).
 */
export async function unlock(bytes, password = '') {
  let doc;
  try {
    doc = await CryptDocument.load(bytes, { password, updateMetadata: false });
  } catch {
    throw new NotEditableError('This PDF is password-protected in a way Smirk PDF cannot unlock, so it cannot save changes to it.');
  }
  delete doc.context.trailerInfo.Encrypt;
  // The old encryption dictionary and the old cross-reference streams (kept as raw bytes,
  // and naming /Encrypt) come along as loose objects; readers would take the file as
  // still locked.
  const name = (k) => CryptName.of(k);
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof CryptStream ? obj.dict : obj instanceof CryptDict ? obj : null;
    const raw = obj instanceof CryptRaw && obj.data ? String.fromCharCode(...obj.data.subarray(0, 4096)) : '';
    const encryptDict = dict?.get(name('Filter')) === name('Standard') && dict.has(name('O')) && dict.has(name('U'));
    if (encryptDict || dict?.has(name('Encrypt')) || dict?.get(name('Type')) === name('XRef') || /\/(Encrypt|XRef)\b/.test(raw)) {
      doc.context.delete(ref);
    }
  }
  return doc.save({ useObjectStreams: false });
}

/** Protects finished PDF bytes with a password (AES-256), as the source file was. */
export async function lock(bytes, password) {
  const doc = await CryptDocument.load(bytes, { updateMetadata: false });
  doc.encrypt({ userPassword: password, ownerPassword: password });
  return doc.save();
}

/** Loads a source for writing, unlocking it first if it has a password. */
export async function loadForWrite(bytes, password) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (!isEncryptedError(e)) throw e;
    return PDFDocument.load(await unlock(bytes, password), { updateMetadata: false });
  }
}

/**
 * The password the result should keep: the first document's if it had one, else that of
 * any password-protected file whose pages are in it. '' (none) for files that only
 * restricted changes. Pages from a protected file never end up in an unprotected one.
 */
function outputPassword(sources, entries) {
  if (sources[0]?.password) return sources[0].password;
  const used = new Set(entries.filter((e) => !e.blank).map((e) => e.src));
  return sources.find((s, i) => used.has(i) && s.password)?.password ?? '';
}

/**
 * Builds the PDF for the whole edited document. The first source is used as the base
 * and its pages are reused (not copied), so its bookmarks, form fields, links and
 * document info survive; pages from other files are copied in.
 * @param sources [{ bytes, password? }]  @param entries page list (see pages.js)
 * @param opts.keepPassword false to write the result without a password (for printing);
 *                        otherwise a password-protected source keeps its password
 * @param opts.fontBytes  the default TrueType font for added text (any language); without
 *                        it the built-in Helvetica is used, which only covers Western characters
 * @param opts.fontFor    (font: { family, bold, italic }) -> { key, bytes } | null, the font
 *                        file a text mark asked for. Text it cannot show (a missing ₱, or a
 *                        font its maker does not allow in documents) uses the default.
 * @returns Uint8Array
 */
export async function buildDocument(sources, entries, opts = {}) {
  const base = await loadForWrite(sources[0].bytes, sources[0].password);
  return protect(await assemble(base, base, sources, entries, opts), sources, entries, opts);
}

async function protect(bytes, sources, entries, opts) {
  const pw = opts.keepPassword === false ? '' : outputPassword(sources, entries);
  return pw ? lock(bytes, pw) : bytes;
}

/** Builds a new PDF with just the given entries (extract / split). */
export async function buildExtract(sources, entries, opts = {}) {
  return protect(await assemble(await PDFDocument.create(), null, sources, entries, opts), sources, entries, opts);
}

async function assemble(out, base, sources, entries, opts) {
  const embedded = new Map(); // font key -> PDFFont, so each font goes in once
  const embed = async (key, make) => {
    if (!embedded.has(key)) embedded.set(key, await make());
    return embedded.get(key);
  };
  const defaultFont = () => embed('default', async () => {
    if (!opts.fontBytes) return out.embedFont(StandardFonts.Helvetica);
    out.registerFontkit(fontkit);
    return out.embedFont(opts.fontBytes, { subset: true });
  });
  /** The font for a text mark: the one it asked for if usable for its text, else the default. */
  const getFont = async (a) => {
    const want = a?.font && opts.fontFor?.(a.font);
    if (want && fontCanShow(want.bytes, a.text)) {
      out.registerFontkit(fontkit);
      // OpenType (CFF) fonts are embedded whole: subsetting them is unreliable in pdf-lib.
      const cff = String.fromCharCode(...want.bytes.slice(0, 4)) === 'OTTO';
      return embed(want.key, () => out.embedFont(want.bytes, { subset: !cff }));
    }
    return defaultFont();
  };

  const loaded = new Map();
  if (base) loaded.set(0, base);
  const load = async (src) => {
    if (!loaded.has(src)) loaded.set(src, await loadForWrite(sources[src].bytes, sources[src].password));
    return loaded.get(src);
  };

  // Copy foreign pages in one batch per source (shared fonts/images are copied once).
  const pagesFor = new Map(); // entry id -> PDFPage in `out`
  const bySrc = new Map();
  for (const e of entries) {
    if (e.blank) continue;
    if (!bySrc.has(e.src)) bySrc.set(e.src, []);
    bySrc.get(e.src).push(e);
  }
  for (const [src, list] of bySrc) {
    const doc = await load(src);
    if (doc === out) {
      const own = out.getPages();
      for (const e of list) pagesFor.set(e.id, own[e.page]);
    } else {
      const copied = await out.copyPages(doc, list.map((e) => e.page));
      list.forEach((e, i) => pagesFor.set(e.id, copied[i]));
    }
  }

  // Empty the page tree, then add the pages back in the new order.
  while (out.getPageCount()) out.removePage(out.getPageCount() - 1);
  for (const e of entries) {
    let page;
    if (e.blank) {
      page = out.addPage([e.w, e.h]);
      page.setRotation(degrees(norm(e.rot ?? 0)));
    } else {
      page = pagesFor.get(e.id);
      out.addPage(page);
      page.setRotation(degrees(norm(page.getRotation().angle + e.rot)));
    }
    if (e.annots?.length) await drawAnnots(out, page, e.annots, getFont);
  }
  return out.save();
}

/**
 * The page's existing content may leave its drawing state changed (a scale, a colour)
 * without restoring it; wrapping it in save/restore (q … Q) makes our marks start clean.
 */
function isolateExisting(page) {
  const ctx = page.doc.context;
  page.node.normalize();
  const start = ctx.register(page.createContentStream(pushGraphicsState()));
  const end = ctx.register(page.createContentStream(popGraphicsState()));
  page.node.wrapContentStreams(start, end);
}

const hex = (c) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);
const dataUrlBytes = (url) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));
// drawSvgPath measures y downwards from its origin; we work in PDF space (y up).
const svgPath = (pts, close) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${-y}`).join(' ') + (close ? ' Z' : '');

/** Draws the annotations into the page (they become part of its content). */
/** True if the font file may be put in a PDF and has a glyph for every character of text. */
export function fontCanShow(bytes, text) {
  try {
    const f = fontkit.create(bytes);
    if (!f.hasGlyphForCodePoint || embeddingRestricted(f['OS/2']?.fsType)) return false;
    for (const ch of text.replace(/\s/g, '')) if (!f.hasGlyphForCodePoint(ch.codePointAt(0))) return false;
    return true;
  } catch {
    return false;
  }
}

async function drawAnnots(doc, page, annots, getFont) {
  // "Edit text": take the old words out of the page where we safely can; the cover below
  // still hides anything that had to stay.
  const covers = annots.filter((a) => a.type === 'text' && a.cover).map((a) => {
    const c = a.cover;
    return [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]].map(([x, y]) => localToPdf(a, x, y));
  });
  if (covers.length) removeTextFromPage(page, covers);
  isolateExisting(page);
  for (const a of annots) {
    switch (a.type) {
      case 'text': {
        if (a.cover) {
          // "Edit text": hide the page's own words under a box in the paper's colour.
          const c = a.cover;
          const [cx, cy] = localToPdf(a, c.x0, c.y1); // drawRectangle starts at the bottom-left
          page.drawRectangle({ x: cx, y: cy, width: c.x1 - c.x0, height: c.y1 - c.y0, rotate: degrees(a.rot), color: hex(c.color) });
        }
        if (!a.text.trim()) break; // the words were deleted: only the cover stays
        const font = await getFont(a);
        for (const { line, y } of textLines(a)) {
          if (!line) continue;
          const [px, py] = localToPdf(a, 0, y);
          try {
            page.drawText(line, { x: px, y: py, size: a.size, font, color: hex(a.color), rotate: degrees(a.rot) });
            if (a.font?.underline) {
              const uy = y + a.size * UNDERLINE_OFFSET;
              const [sx, sy] = localToPdf(a, 0, uy);
              const [ex, ey] = localToPdf(a, font.widthOfTextAtSize(line, a.size), uy);
              page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: a.size * UNDERLINE_THICKNESS, color: hex(a.color) });
            }
          } catch (e) {
            if (/cannot encode/i.test(e.message)) throw new Error(`The text “${line}” has characters the built-in font cannot show.`);
            throw e;
          }
        }
        break;
      }
      case 'image': {
        // Photos stay JPEG (much smaller); drawings and pictures with see-through parts are PNG.
        const bytes = dataUrlBytes(a.src);
        const img = a.src.startsWith('data:image/jpeg') ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
        const [px, py] = localToPdf(a, 0, a.h); // drawImage places the bottom-left corner
        page.drawImage(img, { x: px, y: py, width: a.w, height: a.h, rotate: degrees(a.rot) });
        break;
      }
      case 'rect':
      case 'highlight': {
        const x = Math.min(a.x1, a.x2), y = Math.min(a.y1, a.y2);
        const box = { x, y, width: Math.abs(a.x2 - a.x1), height: Math.abs(a.y2 - a.y1) };
        if (a.type === 'rect') page.drawRectangle({ ...box, borderColor: hex(a.color), borderWidth: a.width });
        else page.drawRectangle({ ...box, color: hex(a.color), opacity: HIGHLIGHT_OPACITY, blendMode: BlendMode.Multiply });
        break;
      }
      case 'ink':
        if (a.points.length === 1) {
          const [[x, y]] = a.points;
          page.drawCircle({ x, y, size: a.width / 2, color: hex(a.color) });
        } else {
          page.drawSvgPath(svgPath(a.points), { x: 0, y: 0, borderColor: hex(a.color), borderWidth: a.width, borderLineCap: LineCapStyle.Round });
        }
        break;
      case 'arrow': {
        const h = arrowHead(a);
        page.drawLine({ start: { x: a.x1, y: a.y1 }, end: { x: h.shaftEnd[0], y: h.shaftEnd[1] }, thickness: a.width, color: hex(a.color), lineCap: LineCapStyle.Round });
        page.drawSvgPath(svgPath([[a.x2, a.y2], h.left, h.right], true), { x: 0, y: 0, color: hex(a.color) });
        break;
      }
      default:
        break;
    }
  }
}
