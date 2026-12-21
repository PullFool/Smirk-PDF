// Writing the edited page list out as a PDF, with pdf-lib.
import { PDFDocument, degrees, EncryptedPDFError } from 'pdf-lib';
import { norm } from './pages.js';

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
 * @param sources [{ bytes }]  @param entries page list (see pages.js)  @returns Uint8Array
 */
export async function buildDocument(sources, entries) {
  const base = await loadForWrite(sources[0].bytes);
  return assemble(base, base, sources, entries);
}

/** Builds a new PDF with just the given entries (extract / split). */
export async function buildExtract(sources, entries) {
  return assemble(await PDFDocument.create(), null, sources, entries);
}

async function assemble(out, base, sources, entries) {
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
    if (e.blank) { out.addPage([e.w, e.h]); continue; }
    const page = pagesFor.get(e.id);
    out.addPage(page);
    page.setRotation(degrees(norm(page.getRotation().angle + e.rot)));
  }
  return out.save();
}
