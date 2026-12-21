// Text search over pdf.js text content. Pure functions, so they are unit-tested.

/**
 * One page's text as a single string, plus where each text item starts in it.
 * Items that end a line get a space after them, so a phrase that wraps onto the
 * next line still matches ("annual" + EOL + "report" finds "annual report").
 */
export function pageText(items) {
  let text = '';
  const starts = [];
  for (const it of items) {
    starts.push(text.length);
    text += it.str ?? '';
    if (it.hasEOL) text += ' ';
  }
  return { text, starts };
}

/** Case-insensitive matches of query in text, as [start, end) pairs. Whitespace runs match any whitespace. */
export function findInText(text, query) {
  const q = query.trim();
  if (!q) return [];
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(escaped, 'giu');
  const out = [];
  for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length]);
  return out;
}

/**
 * The parts of one text item covered by matches, relative to the item's own string.
 * matches: [{ start, end, id }] in page-text offsets. Returns [{ from, to, id }].
 */
export function piecesForItem(itemStart, itemLength, matches) {
  const itemEnd = itemStart + itemLength;
  const out = [];
  for (const m of matches) {
    const from = Math.max(m.start, itemStart);
    const to = Math.min(m.end, itemEnd);
    if (from < to) out.push({ from: from - itemStart, to: to - itemStart, id: m.id });
  }
  return out;
}
