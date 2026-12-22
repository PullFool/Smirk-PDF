// Annotations: marks added on top of a page (text, signature image, highlight, ink,
// box, arrow). They live on the page entry (entry.annots) until the file is saved, when
// save.js draws them into the page. Coordinates are in the page's own PDF space
// (points, y up, before any rotation), so they turn together with the page.
//
// text  { id, type: 'text', x, y, rot, size, color, text }      (x,y) = top-left corner
// image { id, type: 'image', x, y, rot, w, h, src }              src = PNG data URL
//   For these two, "rot" is how far the page view was turned when they were placed, so
//   they read upright on screen: local axes run right/down as seen then.
// rect / highlight { id, type, x1, y1, x2, y2, color, width? }
// ink   { id, type: 'ink', points: [[x, y], ...], color, width }
// arrow { id, type: 'arrow', x1, y1, x2, y2, color, width }
// All functions are pure.

export const TEXT_LINE = 1.2;     // line height, times the font size
export const TEXT_BASELINE = 0.9; // first baseline below the top, times the font size
// Underline: drawn by us (fonts have no underline file), the same on screen and in the PDF.
export const UNDERLINE_OFFSET = 0.13;    // below the baseline, times the font size
export const UNDERLINE_THICKNESS = 0.06; // times the font size

let nextId = 1;
export const annotId = () => `a${Date.now().toString(36)}${nextId++}`;

/** Unit vectors, in PDF space, of "right" and "down" as seen with the view turned rot degrees. */
export function axes(rot) {
  const r = (rot * Math.PI) / 180;
  const tidy = (n) => (Math.round(n * 1e9) / 1e9) || 0; // exact 0/±1 at quarter turns, no -0
  const c = tidy(Math.cos(r)), s = tidy(Math.sin(r));
  return { u: [c, s], v: [s, tidy(-c)] };
}

/** A point given in a text/image box's local frame (right, down from its corner) in PDF space. */
export function localToPdf(a, lx, ly) {
  const { u, v } = axes(a.rot);
  return [a.x + lx * u[0] + ly * v[0], a.y + lx * u[1] + ly * v[1]];
}

/** The reverse: a PDF point in the box's local frame. */
export function pdfToLocal(a, px, py) {
  const { u, v } = axes(a.rot);
  const dx = px - a.x, dy = py - a.y;
  return [dx * u[0] + dy * u[1], dx * v[0] + dy * v[1]];
}

/** Baselines of each line of a text annotation, in its local frame. */
export const textLines = (a) => a.text.split('\n').map((line, i) => ({ line, y: a.size * (TEXT_BASELINE + i * TEXT_LINE) }));

/** Arrow: the shaft end (stopping short of the tip) and the two back corners of the head. */
export function arrowHead(a) {
  const dx = a.x2 - a.x1, dy = a.y2 - a.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const L = Math.min(Math.max(8, a.width * 4), len);
  const bx = a.x2 - ux * L, by = a.y2 - uy * L;
  return {
    shaftEnd: [a.x2 - ux * L * 0.8, a.y2 - uy * L * 0.8],
    left: [bx - uy * L * 0.5, by + ux * L * 0.5],
    right: [bx + uy * L * 0.5, by - ux * L * 0.5],
  };
}

/** The same annotation moved by (dx, dy) PDF points. */
export function translate(a, dx, dy) {
  switch (a.type) {
    case 'text': case 'image': return { ...a, x: a.x + dx, y: a.y + dy };
    case 'ink': return { ...a, points: a.points.map(([x, y]) => [x + dx, y + dy]) };
    default: return { ...a, x1: a.x1 + dx, y1: a.y1 + dy, x2: a.x2 + dx, y2: a.y2 + dy };
  }
}

// ---- edits on the page list ----
const onEntry = (entries, entryId, fn) => entries.map((e) => (e.id === entryId ? { ...e, annots: fn(e.annots ?? []) } : e));

export const addAnnot = (entries, entryId, a) => onEntry(entries, entryId, (list) => [...list, a]);
export const replaceAnnot = (entries, entryId, a) => onEntry(entries, entryId, (list) => list.map((x) => (x.id === a.id ? a : x)));
export const removeAnnot = (entries, entryId, id) => onEntry(entries, entryId, (list) => list.filter((x) => x.id !== id));

export const hasAnnots = (entries) => entries.some((e) => e.annots?.length);

/** Thins a freehand stroke: drops points closer than minDist to the last kept one. */
export function simplify(points, minDist) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = out[out.length - 1];
    if (Math.hypot(points[i][0] - px, points[i][1] - py) >= minDist) out.push(points[i]);
  }
  out.push(points[points.length - 1]);
  return out;
}
