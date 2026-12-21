import { useEffect, useMemo, useRef, useState } from 'react';
import { findInText } from './search.js';

/**
 * Searches every page (in the background, page by page) and tracks which hit is active.
 * Returns hits [{ page, start, end, id }], hits grouped by page, the active hit, and
 * activeSeq, which changes on every jump so the view scrolls to the hit again.
 */
export function useSearch(doc, query) {
  const [hits, setHits] = useState([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(-1);
  const [activeSeq, setActiveSeq] = useState(0);
  const runId = useRef(0);

  useEffect(() => {
    const id = ++runId.current;
    setHits([]);
    setActive(-1);
    if (!doc || !query.trim()) { setSearching(false); return; }
    setSearching(true);
    const timer = setTimeout(async () => {
      const found = [];
      let shownAny = false;
      const n = doc.sizes.length;
      for (let p = 0; p < n; p++) {
        const { text } = await doc.getText(p);
        if (runId.current !== id) return; // a newer search started
        for (const [start, end] of findInText(text, query)) found.push({ page: p, start, end, id: found.length });
        // Jump to the first hit as soon as it is found; refresh the count every few pages.
        if (found.length && !shownAny) {
          shownAny = true;
          setHits([...found]);
          setActive(0);
          setActiveSeq((s) => s + 1);
        } else if (p % 10 === 9) {
          setHits([...found]);
        }
      }
      setHits(found);
      setSearching(false);
    }, 200);
    return () => clearTimeout(timer);
  }, [doc, query]);

  const byPage = useMemo(() => {
    const m = new Map();
    for (const h of hits) {
      if (!m.has(h.page)) m.set(h.page, []);
      m.get(h.page).push(h);
    }
    return m;
  }, [hits]);

  const go = (dir) => {
    if (!hits.length) return;
    setActive((a) => (a + dir + hits.length) % hits.length);
    setActiveSeq((s) => s + 1);
  };

  return {
    hits, byPage, searching,
    active: hits[active] ?? null, activeIndex: active, activeSeq,
    next: () => go(1), prev: () => go(-1),
  };
}
