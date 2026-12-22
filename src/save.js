// Writing the edited page list out as a PDF, with pdf-lib.
import {
  PDFDocument, degrees, EncryptedPDFError, rgb, pushGraphicsState, popGraphicsState, StandardFonts, BlendMode, LineCapStyle,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { embeddingRestricted } from './fonts.js';
import { norm } from './pages.js';
import { removeTextFromPage } from './redact.js';
import { localToPdf, textLines, arrowHead, UNDERLINE_OFFSET, UNDERLINE_THICKNESS } from './annots.js';

export const HIGHLIGHT_OPACITY = 0.35;

export class NotEditableError extends Error {}

/** Loads a source for writing; password-protected files cannot be rewritten by pdf-lib. */
export async function loadForWrite(bytes) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError || /encrypt/i.test(e?.message)) {
      throw new NotEditableError('This PDF is password-protected or locked against changes, so Smirk PDF cannot save changes to it.');
    }
    throw e;
  }
}

/**
 * Builds the PDF for the whole edited document. The first source is used as the base
 * and its pages are reused (not copied), so its bookmarks, form fields, links and
 * document info survive; pages from other files are copied in.
 * @param sources [{ bytes }]  @param entries page list (see pages.js)
 * @param opts.fontBytes  the default TrueType font for added text (any language); without
 *                        it the built-in Helvetica is used, which only covers Western characters
 * @param opts.fontFor    (font: { family, bold, italic }) -> { key, bytes } | null, the font
 *                        file a text mark asked for. Text it cannot show (a missing ₱, or a
 *                        font its maker does not allow in documents) uses the default.
 * @returns Uint8Array
 */
export async function buildDocument(sources, entries, opts = {}) {
  const base = await loadForWrite(sources[0].bytes);
  return assemble(base, base, sources, entries, opts);
}

/** Builds a new PDF with just the given entries (extract / split). */
export async function buildExtract(sources, entries, opts = {}) {
  return assemble(await PDFDocument.create(), null, sources, entries, opts);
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
    if (!loaded.has(src)) loaded.set(src, await loadForWrite(sources[src].bytes));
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
