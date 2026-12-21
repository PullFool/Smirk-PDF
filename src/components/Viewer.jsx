import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import PageView from './PageView.jsx';
import { CSS_PER_PDF_UNIT, PAGE_GAP, fitZoom, pageAt } from '../zoom.js';

/**
 * The scrolling column of pages. Owns scroll position; tells the app which page is
 * current and how big the view is (for the fit-width / fit-page zoom modes).
 */
const Viewer = forwardRef(function Viewer(
  { doc, zoom, onZoomFit, onPageChange, onCtrlWheel, matchesByPage, activeId, activeSeq, ann },
  ref,
) {
  const scrollRef = useRef(null);
  const scale = zoom.value * CSS_PER_PDF_UNIT;
  const { sizes } = doc;

  // Top of each page in px, matching the CSS layout (padding PAGE_GAP, PAGE_GAP between pages).
  const tops = useMemo(() => {
    const out = [];
    let y = PAGE_GAP;
    for (const s of sizes) { out.push(y); y += s.h * scale + PAGE_GAP; }
    return out;
  }, [sizes, scale]);

  const goTo = useCallback((i) => {
    const el = scrollRef.current;
    if (el && tops[i] !== undefined) el.scrollTop = tops[i] - PAGE_GAP;
  }, [tops]);

  useImperativeHandle(ref, () => ({ goTo, element: () => scrollRef.current }), [goTo]);

  // Keep the same spot of the same page in view when the zoom changes.
  const anchor = useRef(null);
  const lastTops = useRef(tops);
  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!tops.length) return;
    // At the very bottom the last page may be too short to reach the reading line.
    const atBottom = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    const i = atBottom ? tops.length - 1 : pageAt(tops, el.scrollTop, el.clientHeight);
    const h = sizes[i].h * scale;
    anchor.current = { i, frac: (el.scrollTop - tops[i]) / h };
    onPageChange(i);
  }, [tops, sizes, scale, onPageChange]);

  useLayoutEffect(() => {
    if (lastTops.current === tops) return;
    lastTops.current = tops;
    const el = scrollRef.current;
    const a = anchor.current;
    if (!el || !a) return;
    const i = Math.min(a.i, tops.length - 1); // pages may have been deleted
    el.scrollTop = tops[i] + a.frac * sizes[i].h * scale;
  }, [tops, sizes, scale]);

  // Fit modes follow the window size.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom.mode === 'custom') return;
    // Fit the typical page (median size), so one landscape page in a portrait document
    // does not shrink every other page; that page scrolls sideways instead.
    const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    const maxW = median(sizes.map((s) => s.w));
    const maxH = median(sizes.map((s) => s.h));
    // The vertical scrollbar is always shown (CSS), so fitting cannot make it appear
    // and change the width again.
    const fit = () => onZoomFit(fitZoom(zoom.mode, maxW, maxH, el.clientWidth, el.clientHeight));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoom.mode, sizes, onZoomFit]);

  // Ctrl + mouse wheel zooms (needs a non-passive listener to stop the page scrolling).
  useEffect(() => {
    const el = scrollRef.current;
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      onCtrlWheel(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onCtrlWheel]);

  return (
    <div ref={scrollRef} className="viewer" data-testid="viewer" onScroll={onScroll}>
      <div className="pages" style={{ padding: PAGE_GAP, gap: PAGE_GAP }}>
        {doc.entries.map((e, i) => {
          const source = e.blank ? null : doc.sources[e.src];
          return (
            <PageView key={e.id} entry={e} pdf={source?.pdf} sources={doc.sources} getText={source?.getText} index={i} ann={ann}
              width={sizes[i].w} height={sizes[i].h} scale={scale}
              matches={matchesByPage.get(i)} activeId={activeId} activeSeq={activeSeq} scrollRoot={scrollRef} />
          );
        })}
      </div>
    </div>
  );
});

export default Viewer;
