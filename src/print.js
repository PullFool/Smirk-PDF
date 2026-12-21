// Printing: draw each page as an image at print resolution into a hidden container
// that only the print stylesheet shows, then open the system print dialog.
import { norm } from './pages.js';

const PRINT_DPI = 150;

/**
 * @param view       { entries, sources, sizes } — the document as edited
 * @param onProgress (done, total) => void
 * @param isCancelled () => boolean
 * @returns the container (already filled), or null if cancelled
 */
export async function preparePrint(view, onProgress, isCancelled) {
  const root = document.getElementById('print-root');
  clearPrint();
  const total = view.entries.length;
  for (let i = 0; i < total; i++) {
    if (isCancelled()) { clearPrint(); return null; }
    const e = view.entries[i];
    const k = PRINT_DPI / 72;
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(view.sizes[i].w * k);
    canvas.height = Math.floor(view.sizes[i].h * k);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const viewport = { width: canvas.width, height: canvas.height };
    if (!e.blank) {
      const page = await view.sources[e.src].pdf.getPage(e.page + 1);
      const vp = page.getViewport({ scale: k, rotation: norm(page.rotate + e.rot) });
      await page.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
    }
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    img.className = viewport.width > viewport.height ? 'landscape' : 'portrait';
    await img.decode().catch(() => {});
    const sheet = document.createElement('div');
    sheet.className = 'print-page';
    sheet.append(img);
    root.append(sheet);
    onProgress(i + 1, total);
  }
  return root;
}

export function clearPrint() {
  const root = document.getElementById('print-root');
  for (const img of root.querySelectorAll('img')) URL.revokeObjectURL(img.src);
  root.replaceChildren();
}
