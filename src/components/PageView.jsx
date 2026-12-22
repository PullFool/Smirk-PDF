import { memo, useEffect, useRef, useState } from 'react';
import { pdfjs } from '../pdf.js';
import { piecesForItem } from '../search.js';
import { norm } from '../pages.js';
import { entryViewport } from '../viewport.js';
import AnnotLayer from './AnnotLayer.jsx';

const MAX_CANVAS_PIXELS = 16_000_000; // beyond this Chromium may refuse to draw the canvas

/**
 * One page: a canvas with the picture, and pdf.js's invisible text layer on top for
 * selecting/copying text and showing search hits. Renders only near the viewport.
 */
function PageView({ entry, pdf, sources, index, width, height, scale, getText, matches, activeId, activeSeq, scrollRoot, ann }) {
  const boxRef = useRef(null);
  const canvasHolder = useRef(null);
  const textRef = useRef(null);
  const [near, setNear] = useState(false);
  const [textReady, setTextReady] = useState(0); // bumps each time the text layer is rebuilt
  const items = useRef(null);
  const handledSeq = useRef(-1);
  const pageRef = useRef(null); // the pdf.js page once loaded (font names for Edit text)

  // Render only pages within a screen or two of what is visible.
  useEffect(() => {
    const el = boxRef.current;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: scrollRoot.current, rootMargin: '1200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    if (!near) {
      // Free the memory of pages far away.
      canvasHolder.current?.replaceChildren();
      textRef.current?.replaceChildren();
      if (boxRef.current) delete boxRef.current.dataset.rendered;
      items.current = null;
      return;
    }
    if (entry.blank) {
      boxRef.current.dataset.rendered = 'true';
      return;
    }
    let cancelled = false;
    let renderTask = null;
    let textLayer = null;
    (async () => {
      const page = await pdf.getPage(entry.page + 1);
      if (cancelled) return;
      pageRef.current = page;
      const viewport = page.getViewport({ scale, rotation: norm(page.rotate + entry.rot) });
      const dpr = window.devicePixelRatio || 1;
      let out = dpr;
      if (viewport.width * viewport.height * out * out > MAX_CANVAS_PIXELS) {
        out = Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height));
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * out);
      canvas.height = Math.floor(viewport.height * out);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      renderTask = page.render({
        canvasContext: canvas.getContext('2d', { alpha: false }),
        viewport,
        transform: out !== 1 ? [out, 0, 0, out, 0, 0] : null,
      });
      try {
        await renderTask.promise;
      } catch (e) {
        if (e?.name === 'RenderingCancelledException') return;
        throw e;
      }
      if (cancelled) return;
      // Swap in the finished canvas only now, so zooming never flashes a blank page.
      canvasHolder.current.replaceChildren(canvas);
      boxRef.current.dataset.rendered = 'true';

      const text = await getText(entry.page);
      if (cancelled) return;
      const holder = textRef.current;
      holder.replaceChildren();
      holder.style.setProperty('--scale-factor', String(scale));
      textLayer = new pdfjs.TextLayer({ textContentSource: text.content, container: holder, viewport });
      await textLayer.render();
      if (cancelled) return;
      items.current = { divs: textLayer.textDivs, text };
      setTextReady((n) => n + 1);
    })().catch((e) => { if (!cancelled) console.error(`page ${index + 1}:`, e); });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
    // Only the picture depends on these; adding a mark changes entry.annots, not this.
  }, [near, pdf, entry.blank, entry.page, entry.rot, scale, getText]);

  // Search hits: wrap the matched characters of each text span in <span class="hit">.
  useEffect(() => {
    const cur = items.current;
    if (!cur) return;
    const { divs, text } = cur;
    let activeEl = null;
    divs.forEach((div, i) => {
      const str = text.items[i].str;
      const pieces = matches?.length ? piecesForItem(text.starts[i], str.length, matches) : [];
      if (!pieces.length) {
        if (div.childElementCount) div.textContent = str;
        return;
      }
      const frag = document.createDocumentFragment();
      let pos = 0;
      for (const p of pieces) {
        if (p.from > pos) frag.append(str.slice(pos, p.from));
        const mark = document.createElement('span');
        mark.className = p.id === activeId ? 'hit active' : 'hit';
        mark.textContent = str.slice(p.from, p.to);
        frag.append(mark);
        if (p.id === activeId && !activeEl) activeEl = mark;
        pos = p.to;
      }
      if (pos < str.length) frag.append(str.slice(pos));
      div.replaceChildren(frag);
    });
    if (activeEl && handledSeq.current !== activeSeq) {
      handledSeq.current = activeSeq;
      activeEl.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }, [matches, activeId, activeSeq, textReady]);

  // What Edit text needs from this page: its text, real font names, and the picture.
  const pageText = entry.blank ? null : {
    content: async () => (await getText(entry.page)).content,
    fontName: (id) => {
      const objs = pageRef.current?.commonObjs;
      try { return objs?.has(id) ? objs.get(id)?.name ?? '' : ''; } catch { return ''; }
    },
    canvas: () => canvasHolder.current?.querySelector('canvas') ?? null,
  };

  return (
    <div ref={boxRef} className="page" data-testid="page" data-page={index + 1}
      style={{ width: width * scale, height: height * scale }}>
      <div ref={canvasHolder} className="canvas-holder" />
      <div ref={textRef} className="textLayer" />
      {near && <AnnotLayer entry={entry} viewport={entryViewport(entry, sources, scale)} ann={ann} pageText={pageText} />}
    </div>
  );
}

export default memo(PageView);
