// Zoom math. "zoom" is what the user sees (1 = 100% = the page's real printed size);
// pdf.js wants a render scale where 1 = 72 dpi, so 100% on a 96 dpi screen is 96/72.
export const CSS_PER_PDF_UNIT = 96 / 72;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 6;
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6];
export const PAGE_GAP = 12; // px between pages, and around them

export const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * Zoom that fits a page (in PDF units) into a box (in CSS px).
 * mode 'width': page width fills the box; 'page': the whole page is visible.
 */
export function fitZoom(mode, pageW, pageH, boxW, boxH) {
  const byWidth = (boxW - PAGE_GAP * 2) / (pageW * CSS_PER_PDF_UNIT);
  if (mode === 'width') return clampZoom(byWidth);
  const byHeight = (boxH - PAGE_GAP * 2) / (pageH * CSS_PER_PDF_UNIT);
  return clampZoom(Math.min(byWidth, byHeight));
}

/** Next zoom step in or out from the current zoom (which may sit between steps). */
export function stepZoom(zoom, dir) {
  const eps = 0.001;
  if (dir > 0) return ZOOM_STEPS.find((s) => s > zoom + eps) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < zoom - eps) ?? ZOOM_STEPS[0];
}

/** Index of the page that is "current": the last one whose top edge is above the reading line. */
export function pageAt(tops, scrollTop, viewHeight) {
  const line = scrollTop + Math.min(viewHeight * 0.35, 200);
  let lo = 0, hi = tops.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid] <= line) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
