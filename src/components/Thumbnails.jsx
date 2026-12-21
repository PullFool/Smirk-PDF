import { memo, useEffect, useRef, useState } from 'react';
import { norm } from '../pages.js';

const THUMB_W = 116; // px, for the longer side of a portrait page's width

function Thumb({ entry, pdf, index, w, h, current, selected, onPick, rootRef, dnd }) {
  const ref = useRef(null);
  const holder = useRef(null);
  const [near, setNear] = useState(false);
  const scale = THUMB_W / Math.max(w, h * 0.75);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { root: rootRef.current, rootMargin: '600px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [rootRef]);

  useEffect(() => {
    if (!near || entry.blank) return;
    let task = null;
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(entry.page + 1);
      if (cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: scale * dpr, rotation: norm(page.rotate + entry.rot) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport });
      await task.promise;
      if (!cancelled) holder.current.replaceChildren(canvas);
    })().catch((e) => { if (e?.name !== 'RenderingCancelledException') console.error(e); });
    return () => { cancelled = true; task?.cancel(); };
  }, [near, pdf, entry, scale]);

  useEffect(() => {
    if (current) ref.current.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const cls = ['thumb', current && 'current', selected && 'selected', dnd.over === index && `drop-${dnd.side}`].filter(Boolean).join(' ');
  return (
    <button ref={ref} type="button" className={cls} data-testid="thumb" data-selected={selected || undefined}
      onClick={(e) => onPick(index, e)} title={`Page ${index + 1}`}
      draggable onDragStart={(e) => dnd.start(e, index)} onDragOver={(e) => dnd.over_(e, index)}
      onDragLeave={() => dnd.leave(index)} onDrop={(e) => dnd.drop(e, index)} onDragEnd={dnd.end}>
      <div ref={holder} className="thumb-img" style={{ width: w * scale, height: h * scale }} />
      <span>{index + 1}</span>
    </button>
  );
}
const MemoThumb = memo(Thumb);

/**
 * Page thumbnails. Click selects (Ctrl adds, Shift selects a range) and jumps to the
 * page; dragging thumbnails moves those pages.
 */
export default function Thumbnails({ view, current, selected, onPick, onDragPick, onMove }) {
  const rootRef = useRef(null);
  const [drag, setDrag] = useState({ over: -1, side: 'before' });

  const dnd = {
    over: drag.over,
    side: drag.side,
    start(e, i) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-pdfool-pages', String(i));
      // Dragging a page that is not selected moves just that page.
      onDragPick(i);
    },
    over_(e, i) {
      if (!e.dataTransfer.types.includes('application/x-pdfool-pages')) return; // files from outside: open them
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const side = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
      if (drag.over !== i || drag.side !== side) setDrag({ over: i, side });
    },
    leave(i) { if (drag.over === i) setDrag({ over: -1, side: 'before' }); },
    drop(e, i) {
      if (!e.dataTransfer.types.includes('application/x-pdfool-pages')) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const before = e.clientY < r.top + r.height / 2 ? i : i + 1;
      setDrag({ over: -1, side: 'before' });
      onMove(Number(e.dataTransfer.getData('application/x-pdfool-pages')), before);
    },
    end() { setDrag({ over: -1, side: 'before' }); },
  };

  return (
    <aside ref={rootRef} className="sidebar" data-testid="sidebar">
      {view.entries.map((e, i) => (
        <MemoThumb key={e.id} entry={e} pdf={e.blank ? null : view.sources[e.src].pdf} index={i}
          w={view.sizes[i].w} h={view.sizes[i].h} current={i === current} selected={selected.has(e.id)}
          onPick={onPick} rootRef={rootRef} dnd={dnd} />
      ))}
    </aside>
  );
}
