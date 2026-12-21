// The edited document is a list of page entries. Edits never touch the PDF bytes; they
// produce a new list, which makes undo trivial and saving a single step at the end.
//
// entry: { id, src, page, rot }   page `page` (0-based) of source file `src`, turned
//                                 an extra `rot` degrees (0/90/180/270) on top of its own
//        { id, blank: true, w, h } an empty page, size in PDF units
// All functions are pure: they return a new list and never change the one given.

let nextId = 1;
const newId = () => `p${nextId++}`;

export const norm = (deg) => ((deg % 360) + 360) % 360;

/** Entries for every page of a source file. */
export function sourcePages(src, count) {
  return Array.from({ length: count }, (_, page) => ({ id: newId(), src, page, rot: 0 }));
}

/** Turn the given pages by delta degrees (+90 = clockwise). */
export function rotate(entries, ids, delta) {
  const set = new Set(ids);
  return entries.map((e) => {
    if (!set.has(e.id)) return e;
    // A blank page has nothing to turn; it just swaps its width and height.
    if (e.blank) return norm(delta) % 180 ? { ...e, w: e.h, h: e.w } : e;
    return { ...e, rot: norm(e.rot + delta) };
  });
}

/** Remove pages. A PDF needs at least one page, so removing all of them is refused. */
export function remove(entries, ids) {
  const set = new Set(ids);
  const left = entries.filter((e) => !set.has(e.id));
  if (!left.length) throw new Error('A PDF needs at least one page. Select fewer pages to delete.');
  return left;
}

/**
 * Move the given pages (kept in their current order) so they sit before the page that
 * is at position `before` now; before = entries.length moves them to the end.
 */
export function move(entries, ids, before) {
  const set = new Set(ids);
  const moving = entries.filter((e) => set.has(e.id));
  const target = entries[before]?.id;
  const rest = entries.filter((e) => !set.has(e.id));
  let at = target === undefined ? rest.length : rest.findIndex((e) => e.id === target);
  if (at < 0) {
    // Dropped onto one of the moving pages: they stay where the first of them was.
    at = entries.slice(0, before).filter((e) => !set.has(e.id)).length;
  }
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** Insert a blank page after position `after` (-1 = at the start). */
export function insertBlank(entries, after, size) {
  const blank = { id: newId(), blank: true, w: size.w, h: size.h };
  return [...entries.slice(0, after + 1), blank, ...entries.slice(after + 1)];
}

/** Insert every page of another source file after position `after`. */
export function insertSource(entries, after, src, count) {
  return [...entries.slice(0, after + 1), ...sourcePages(src, count), ...entries.slice(after + 1)];
}

/**
 * Parses a page range like "1-3, 5, 8-" into 0-based positions (sorted, no repeats).
 * Throws with a readable message on bad input.
 */
export function parseRange(text, count) {
  const out = new Set();
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter the pages, for example 1-3, 5');
  for (const part of parts) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$|^(\d+)$/);
    if (!m) throw new Error(`“${part}” is not a page or range`);
    let a, b;
    if (m[3]) { a = b = +m[3]; } else {
      a = m[1] ? +m[1] : 1;
      b = m[2] ? +m[2] : count;
    }
    if (a < 1 || b > count || a > b) throw new Error(`Pages go from 1 to ${count} (“${part}”)`);
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

/** Positions as a short range text: [0,1,2,4] -> "1-3, 5". */
export function formatRange(positions) {
  const s = [...positions].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parts.push(i === j ? `${s[i] + 1}` : `${s[i] + 1}-${s[j] + 1}`);
    i = j;
  }
  return parts.join(', ');
}

/** Size of an entry as shown, given each source page's own size. */
export function entrySize(e, sourceSizes) {
  if (e.blank) return { w: e.w, h: e.h };
  const s = sourceSizes[e.src][e.page];
  return e.rot % 180 ? { w: s.h, h: s.w } : s;
}
