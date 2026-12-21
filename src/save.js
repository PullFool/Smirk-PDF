// Writing the edited page list out as a PDF, with pdf-lib.
import {
  PDFDocument, degrees, EncryptedPDFError, rgb, pushGraphicsState, popGraphicsState, StandardFonts, BlendMode, LineCapStyle,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { norm } from './pages.js';
import { localToPdf, textLines, arrowHead } from './annots.js';

export const HIGHLIGHT_OPACITY = 0.35;

export class NotEditableError extends Error {}

/** Loads a source for writing; password-protected files cannot be rewritten by pdf-lib. */
export async function loadForWrite(bytes) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError || /encrypt/i.test(e?.message)) {
      throw new NotEditableError('This PDF is password-protected or locked against changes, so PDFool cannot save changes to it.');
    }
    throw e;
  }
}

/**
 * Builds the PDF for the whole edited document. The first source is used as the base
 * and its pages are reused (not copied), so its bookmarks, form fields, links and
 * document info survive; pages from other files are copied in.
 * @param sources [{ bytes }]  @param entries page list (see pages.js)
 * @param opts.fontBytes  a TrueType font for added text (any language); without it the
 *                        built-in Helvetica is used, which only covers Western characters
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
  let font = null;
  const getFont = async () => {
    if (!font) {
      if (opts.fontBytes) { out.registerFontkit(fontkit); font = await out.embedFont(opts.fontBytes, { subset: true }); }
      else font = await out.embedFont(StandardFonts.Helvetica);
    }
    return font;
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
async function drawAnnots(doc, page, annots, getFont) {
  isolateExisting(page);
  for (const a of annots) {
    switch (a.type) {
      case 'text': {
        const font = await getFont();
        for (const { line, y } of textLines(a)) {
          if (!line) continue;
          const [px, py] = localToPdf(a, 0, y);
          try {
            page.drawText(line, { x: px, y: py, size: a.size, font, color: hex(a.color), rotate: degrees(a.rot) });
          } catch (e) {
            if (/cannot encode/i.test(e.message)) throw new Error(`The text “${line}” has characters the built-in font cannot show.`);
            throw e;
          }
        }
        break;
      }
      case 'image': {
        const img = await doc.embedPng(dataUrlBytes(a.src));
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
