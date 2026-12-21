import { memo, useEffect, useRef, useState } from 'react';

const THUMB_W = 116; // px

function Thumb({ pdf, index, w, h, current, onSelect, rootRef }) {
  const ref = useRef(null);
  const holder = useRef(null);
  const [near, setNear] = useState(false);
  const scale = THUMB_W / w;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { root: rootRef.current, rootMargin: '600px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [rootRef]);

  useEffect(() => {
    if (!near) return;
    let task = null;
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(index + 1);
      if (cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: scale * dpr });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport });
      await task.promise;
      if (!cancelled) holder.current.replaceChildren(canvas);
    })().catch((e) => { if (e?.name !== 'RenderingCancelledException') console.error(e); });
    return () => { cancelled = true; task?.cancel(); };
  }, [near, pdf, index, scale]);

  useEffect(() => {
    if (current) ref.current.scrollIntoView({ block: 'nearest' });
  }, [current]);

  return (
    <button ref={ref} type="button" className={`thumb${current ? ' current' : ''}`} data-testid="thumb"
      onClick={() => onSelect(index)} title={`Page ${index + 1}`}>
      <div ref={holder} className="thumb-img" style={{ width: THUMB_W, height: h * scale }} />
      <span>{index + 1}</span>
    </button>
  );
}
const MemoThumb = memo(Thumb);

export default function Thumbnails({ doc, current, onSelect }) {
  const rootRef = useRef(null);
  return (
    <aside ref={rootRef} className="sidebar" data-testid="sidebar">
      {doc.sizes.map((s, i) => (
        <MemoThumb key={i} pdf={doc.pdf} index={i} w={s.w} h={s.h} current={i === current} onSelect={onSelect} rootRef={rootRef} />
      ))}
    </aside>
  );
}
