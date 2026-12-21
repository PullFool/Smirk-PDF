// The mapping between a page's PDF space and the pixels on screen, for any entry
// (including blank pages, which have no pdf.js page behind them). It is the same math
// pdf.js uses to draw a page (its PageViewport, which 4.x does not export), so marks
// drawn with it line up with the page exactly. test/viewport.test.js checks that.
import { norm } from './pages.js';

export class Viewport {
  /**
   * @param viewBox  the page's [x0, y0, x1, y1] in PDF points
   * @param scale    CSS px per PDF point
   * @param rotation 0 / 90 / 180 / 270, clockwise
   */
  constructor({ viewBox, scale, rotation, userUnit = 1 }) {
    this.scale = scale;
    this.rotation = norm(rotation);
    const s = scale * userUnit;
    const cx = (viewBox[2] + viewBox[0]) / 2;
    const cy = (viewBox[3] + viewBox[1]) / 2;
    const [a, b, c, d] = { 0: [1, 0, 0, -1], 90: [0, 1, 1, 0], 180: [-1, 0, 0, 1], 270: [0, -1, -1, 0] }[this.rotation];
    let ox, oy;
    if (a === 0) {
      ox = Math.abs(cy - viewBox[1]) * s; oy = Math.abs(cx - viewBox[0]) * s;
      this.width = (viewBox[3] - viewBox[1]) * s; this.height = (viewBox[2] - viewBox[0]) * s;
    } else {
      ox = Math.abs(cx - viewBox[0]) * s; oy = Math.abs(cy - viewBox[1]) * s;
      this.width = (viewBox[2] - viewBox[0]) * s; this.height = (viewBox[3] - viewBox[1]) * s;
    }
    this.transform = [a * s, b * s, c * s, d * s, ox - a * s * cx - c * s * cy, oy - b * s * cx - d * s * cy];
  }

  /** PDF point → px from the page's top-left corner. */
  convertToViewportPoint(x, y) {
    const m = this.transform;
    return [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  }

  /** px from the page's top-left corner → PDF point. */
  convertToPdfPoint(x, y) {
    const m = this.transform;
    const det = m[0] * m[3] - m[1] * m[2];
    return [((x - m[4]) * m[3] - (y - m[5]) * m[2]) / det, (-(x - m[4]) * m[1] + (y - m[5]) * m[0]) / det];
  }
}

/**
 * @param entry   page entry (pages.js)
 * @param sources loaded sources; each has infos[page] = { view, rotate, userUnit } from pdf.js
 * @param scale   CSS px per PDF point
 */
export function entryViewport(entry, sources, scale) {
  if (entry.blank) return new Viewport({ viewBox: [0, 0, entry.w, entry.h], scale, rotation: entry.rot ?? 0 });
  const info = sources[entry.src].infos[entry.page];
  return new Viewport({ viewBox: info.view, scale, rotation: info.rotate + entry.rot, userUnit: info.userUnit });
}
