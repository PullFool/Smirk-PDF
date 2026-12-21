// Printing: draw each page as an image at print resolution into a hidden container
// that only the print stylesheet shows, then open the system print dialog.
const PRINT_DPI = 150;

/**
 * @param pdf       pdf.js document
 * @param onProgress (done, total) => void
 * @param isCancelled () => boolean
 * @returns the container (already filled), or null if cancelled
 */
export async function preparePrint(pdf, onProgress, isCancelled) {
  const root = document.getElementById('print-root');
  clearPrint();
  for (let i = 1; i <= pdf.numPages; i++) {
    if (isCancelled()) { clearPrint(); return null; }
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: PRINT_DPI / 72 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, intent: 'print' }).promise;
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    img.className = viewport.width > viewport.height ? 'landscape' : 'portrait';
    await img.decode().catch(() => {});
    const sheet = document.createElement('div');
    sheet.className = 'print-page';
    sheet.append(img);
    root.append(sheet);
    onProgress(i, pdf.numPages);
  }
  return root;
}

export function clearPrint() {
  const root = document.getElementById('print-root');
  for (const img of root.querySelectorAll('img')) URL.revokeObjectURL(img.src);
  root.replaceChildren();
}
