// Signatures as PNG images: drawn on a pad, or taken from a picture (a scanned or
// photographed signature). The last few are kept so they can be reused.

const KEY = 'pdfool.signatures';
const MAX_SAVED = 10;
const MAX_SIDE = 1000; // px; plenty for a signature, keeps saved PDFs small

/**
 * Crops a canvas to what is drawn on it (non-transparent pixels) plus a small margin.
 * @returns { src: PNG data URL, aspect: height / width } or null when it is empty
 */
export function trimCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const m = 4;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  x1 = Math.min(width - 1, x1 + m); y1 = Math.min(height - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  out.getContext('2d').drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
  return { src: out.toDataURL('image/png'), aspect: h / w };
}

/**
 * Turns a picture file's bytes into a signature image, made smaller if huge.
 * With removeWhite, the light paper background becomes transparent (and the result is
 * cropped to the ink), so it does not cover the page behind it.
 */
export async function imageToSignature(blob, removeWhite) {
  const bitmap = await createImageBitmap(blob);
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  if (!removeWhite) return { src: canvas.toDataURL('image/png'), aspect: canvas.height / canvas.width };
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const light = Math.min(d[i], d[i + 1], d[i + 2]);
    // Fully clear above 215, fade between 160 and 215 so the ink keeps smooth edges.
    if (light >= 215) d[i + 3] = 0;
    else if (light > 160) d[i + 3] = Math.round(d[i + 3] * ((215 - light) / 55));
  }
  ctx.putImageData(img, 0, 0);
  return trimCanvas(canvas);
}

/**
 * A picture for the Image tool, made smaller if huge. Photos (JPEG) stay JPEG so saved
 * PDFs stay small; other pictures become PNG, keeping see-through parts.
 */
export async function imageToPicture(blob) {
  const bitmap = await createImageBitmap(blob);
  const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = /jpe?g/i.test(blob.type);
  return { src: canvas.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.9), aspect: canvas.height / canvas.width };
}

export const savedSignatures = {
  list() {
    try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; }
  },
  add(sig) {
    const list = [sig, ...this.list().filter((s) => s.src !== sig.src)].slice(0, MAX_SAVED);
    // Pictures can be large: if storage is full, drop the oldest until the new one fits.
    while (list.length) {
      try { localStorage.setItem(KEY, JSON.stringify(list)); return; } catch { list.pop(); }
    }
  },
  remove(src) {
    localStorage.setItem(KEY, JSON.stringify(this.list().filter((s) => s.src !== src)));
  },
};
