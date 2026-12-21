// One text extraction per page, shared by the text layer (selection) and search.
import { pageText } from './search.js';

export function createTextCache(pdf) {
  const cache = new Map();
  return function getText(index) {
    if (!cache.has(index)) {
      cache.set(index, pdf.getPage(index + 1)
        .then((page) => page.getTextContent())
        .then((content) => {
          // Marked-content entries (no .str) are not part of what the text layer draws.
          const items = content.items.filter((it) => it.str !== undefined);
          return { content: { ...content, items }, items, ...pageText(items) };
        }));
    }
    return cache.get(index);
  };
}
