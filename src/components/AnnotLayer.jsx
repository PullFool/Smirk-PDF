import { useEffect, useRef, useState } from 'react';
import {
  annotId, arrowHead, axes, localToPdf, pdfToLocal, simplify, textLines, translate, TEXT_LINE, UNDERLINE_OFFSET, UNDERLINE_THICKNESS,
} from '../annots.js';
import { HIGHLIGHT_OPACITY } from '../save.js';

const FONT = 'Arial, Helvetica, sans-serif';
/** Keeps the pointer while dragging; events made by the tour have no real pointer to keep. */
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ } };
const DRAW_TOOLS = new Set(['highlight', 'rect', 'arrow', 'ink']);
const today = () => new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });

/** CSS for a text mark's font (Arial when it has none, and as the fallback). */
export const fontCss = (a) => ({
  fontFamily: a.font?.family ? `"${a.font.family}", ${FONT}` : FONT,
  fontWeight: a.font?.bold ? 700 : 400,
  fontStyle: a.font?.italic ? 'italic' : 'normal',
});

let measureCtx;
/** Width in PDF points of one line of a text annotation. */
function lineWidth(a, line) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const f = fontCss(a);
  measureCtx.font = `${f.fontStyle} ${f.fontWeight} ${a.size}px ${f.fontFamily}`;
  return measureCtx.measureText(line).width;
}
/** Width in PDF points of the longest line of a text annotation. */
export function textWidth(a) {
  return Math.max(a.size * 0.5, ...a.text.split('\n').map((l) => lineWidth(a, l)));
}
const textHeight = (a) => a.size * (1 + (a.text.split('\n').length - 1) * TEXT_LINE + 0.2);

/** Size of a text or image annotation's box in its local frame. */
const boxSize = (a) => (a.type === 'image' ? { w: a.w, h: a.h } : { w: textWidth(a), h: textHeight(a) });

/** Axis-aligned bounds in PDF space, for the selection outline of shapes. */
function bounds(a) {
  const pts = a.type === 'ink' ? a.points : [[a.x1, a.y1], [a.x2, a.y2]];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** One annotation as SVG, drawn in PDF space (the parent group maps it to the screen). */
function Shape({ a, selected, hitWidth, onDown, onResizeDown, onDoubleClick }) {
  // Boxes and lines are grabbed by their line only, so text inside a box stays selectable.
  const hollow = a.type === 'rect' || a.type === 'ink' || a.type === 'arrow';
  const hit = { className: hollow ? 'annot-hit hollow' : 'annot-hit', onPointerDown: onDown, onDoubleClick };
  const outline = { fill: 'none', stroke: '#e0533d', strokeWidth: 1.5, strokeDasharray: '4 3', vectorEffect: 'non-scaling-stroke', pointerEvents: 'none' };
  switch (a.type) {
    case 'text':
    case 'image': {
      const { w, h } = boxSize(a);
      return (
        <g transform={`translate(${a.x} ${a.y}) rotate(${a.rot}) scale(1 -1)`} data-annot={a.type}>
          {a.type === 'text'
            ? textLines(a).map(({ line, y }, i) => (
              <g key={i}>
                <text x={0} y={y} fontSize={a.size} fill={a.color} style={{ whiteSpace: 'pre', ...fontCss(a) }}>{line}</text>
                {a.font?.underline && line && (
                  <line x1={0} x2={lineWidth(a, line)} y1={y + a.size * UNDERLINE_OFFSET} y2={y + a.size * UNDERLINE_OFFSET}
                    stroke={a.color} strokeWidth={a.size * UNDERLINE_THICKNESS} data-underline="" />
                )}
              </g>
            ))
            : <image href={a.src} width={a.w} height={a.h} preserveAspectRatio="none" />}
          <rect {...hit} x={0} y={0} width={w} height={h} fill="transparent" />
          {selected && <rect {...outline} x={-2} y={-2} width={w + 4} height={h + 4} />}
          {selected && a.type === 'image' && (
            <rect className="annot-handle" x={w - 5} y={h - 5} width={10} height={10} onPointerDown={onResizeDown}
              fill="#e0533d" vectorEffect="non-scaling-stroke" />
          )}
        </g>
      );
    }
    case 'rect':
    case 'highlight': {
      const x = Math.min(a.x1, a.x2), y = Math.min(a.y1, a.y2), w = Math.abs(a.x2 - a.x1), h = Math.abs(a.y2 - a.y1);
      return (
        <g data-annot={a.type}>
          {a.type === 'rect'
            ? <rect x={x} y={y} width={w} height={h} fill="none" stroke={a.color} strokeWidth={a.width} />
            : <rect x={x} y={y} width={w} height={h} fill={a.color} fillOpacity={HIGHLIGHT_OPACITY} style={{ mixBlendMode: 'multiply' }} />}
          <rect {...hit} x={x} y={y} width={w} height={h} fill={a.type === 'highlight' ? 'transparent' : 'none'}
            stroke="transparent" strokeWidth={Math.max(a.width ?? 0, hitWidth)} />
          {selected && <rect {...outline} x={x - 2} y={y - 2} width={w + 4} height={h + 4} />}
        </g>
      );
    }
    case 'ink':
    case 'arrow': {
      const b = bounds(a);
      const stroke = { fill: 'none', stroke: a.color, strokeWidth: a.width, strokeLinecap: 'round', strokeLinejoin: 'round' };
      let body;
      let hitPts;
      if (a.type === 'ink') {
        const pts = a.points.map((p) => p.join(',')).join(' ');
        body = a.points.length === 1
          ? <circle cx={a.points[0][0]} cy={a.points[0][1]} r={a.width / 2} fill={a.color} />
          : <polyline points={pts} {...stroke} />;
        hitPts = pts;
      } else {
        const h = arrowHead(a);
        body = <>
          <line x1={a.x1} y1={a.y1} x2={h.shaftEnd[0]} y2={h.shaftEnd[1]} {...stroke} />
          <polygon points={[[a.x2, a.y2], h.left, h.right].map((p) => p.join(',')).join(' ')} fill={a.color} />
        </>;
        hitPts = `${a.x1},${a.y1} ${a.x2},${a.y2}`;
      }
      return (
        <g data-annot={a.type}>
          {body}
          <polyline {...hit} points={hitPts} fill="none" stroke="transparent" strokeWidth={Math.max(a.width, hitWidth)} strokeLinecap="round" />
          {selected && <rect {...outline} x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} />}
        </g>
      );
    }
    default:
      return null;
  }
}

/** Typing a text annotation: a textarea laid over the page where the text will be. */
function TextEditor({ annot, viewport, onCommit, onCancel }) {
  const ref = useRef(null);
  const [value, setValue] = useState(annot.text);
  const done = useRef(false);
  useEffect(() => { ref.current.focus(); ref.current.select(); }, []);
  const [left, top] = viewport.convertToViewportPoint(annot.x, annot.y);
  const finish = (commit) => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(value); else onCancel();
  };
  return (
    <textarea ref={ref} className="text-editor" data-testid="text-editor" value={value} spellCheck={false}
      style={{ left, top, fontSize: annot.size * viewport.scale, color: annot.color, lineHeight: TEXT_LINE, ...fontCss(annot), textDecoration: annot.font?.underline ? 'underline' : 'none' }}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation(); // typing must not trigger page shortcuts (Delete, Home…)
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true); }
      }} />
  );
}

/**
 * The marks on one page, and the mouse handling for adding, selecting, moving and
 * resizing them. Everything is stored in PDF space; `viewport` converts.
 */
export default function AnnotLayer({ entry, viewport, ann }) {
  const svgRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null); // { id, mode: 'move' | 'resize', start, dx, dy, w }
  const { tool } = ann;
  const annots = entry.annots ?? [];
  const selectedId = ann.selected?.entryId === entry.id ? ann.selected.annotId : null;
  const editing = ann.editing?.entryId === entry.id ? ann.editing : null;
  const hitWidth = 10 / viewport.scale; // ~10 px easy-to-grab band around thin lines

  const toPdf = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    return viewport.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top);
  };

  // ---- adding -----------------------------------------------------------------
  const onBackgroundDown = (e) => {
    if (tool === 'select' || e.button !== 0) return;
    e.preventDefault();
    const [x, y] = toPdf(e);
    const rot = viewport.rotation;
    const { style } = ann;
    if (tool === 'text' || tool === 'date') {
      ann.startText(entry.id, { id: annotId(), type: 'text', x, y, rot, size: style.size, color: style.color, font: { ...style.font }, text: tool === 'date' ? today() : '' }, true);
      return;
    }
    if (tool === 'signature') {
      if (!ann.signature) return;
      const w = 160, h = w * ann.signature.aspect;
      const { u, v } = axes(rot);
      // Centre the signature on the click.
      const a = { id: annotId(), type: 'image', rot, w, h, src: ann.signature.src, x: x - (u[0] * w + v[0] * h) / 2, y: y - (u[1] * w + v[1] * h) / 2 };
      ann.add(entry.id, a);
      return;
    }
    if (!DRAW_TOOLS.has(tool)) return;
    capture(svgRef.current, e);
    if (tool === 'ink') setDraft({ id: 'draft', type: 'ink', points: [[x, y]], color: style.color, width: style.width });
    else {
      setDraft({
        id: 'draft', type: tool, x1: x, y1: y, x2: x, y2: y,
        color: tool === 'highlight' ? style.highlight : style.color, width: style.width,
      });
    }
  };

  // ---- selecting, moving, resizing --------------------------------------------
  const onAnnotDown = (e, a) => {
    if (tool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    ann.select(entry.id, a.id);
    capture(e.currentTarget, e);
    setDrag({ id: a.id, mode: 'move', start: toPdf(e), dx: 0, dy: 0 });
  };
  const onResizeDown = (e, a) => {
    e.stopPropagation();
    e.preventDefault();
    capture(e.currentTarget, e);
    setDrag({ id: a.id, mode: 'resize', w: a.w });
  };

  const onMove = (e) => {
    if (draft) {
      const [x, y] = toPdf(e);
      setDraft((d) => (d.type === 'ink' ? { ...d, points: [...d.points, [x, y]] } : { ...d, x2: x, y2: y }));
    } else if (drag) {
      const p = toPdf(e);
      if (drag.mode === 'move') setDrag((d) => ({ ...d, dx: p[0] - d.start[0], dy: p[1] - d.start[1] }));
      else {
        const a = annots.find((x) => x.id === drag.id);
        const [lx] = pdfToLocal(a, ...p);
        setDrag((d) => ({ ...d, w: Math.max(12, lx) }));
      }
    }
  };

  const onUp = () => {
    if (draft) {
      const d = draft;
      setDraft(null);
      const big = d.type === 'ink' ? true : Math.hypot(d.x2 - d.x1, d.y2 - d.y1) > 3;
      if (!big) return;
      const a = { ...d, id: annotId() };
      if (a.type === 'ink') a.points = simplify(a.points, 0.75 / viewport.scale);
      ann.add(entry.id, a, { keepTool: true });
    } else if (drag) {
      const d = drag;
      setDrag(null);
      const a = annots.find((x) => x.id === d.id);
      if (!a) return;
      if (d.mode === 'move' && Math.hypot(d.dx, d.dy) > 0.5) ann.replace(entry.id, translate(a, d.dx, d.dy));
      if (d.mode === 'resize' && d.w !== a.w) ann.replace(entry.id, { ...a, w: d.w, h: d.w * (a.h / a.w) });
    }
  };

  // What to show for an annotation that is being dragged right now.
  const shown = (a) => {
    if (!drag || drag.id !== a.id) return a;
    if (drag.mode === 'move') return translate(a, drag.dx, drag.dy);
    return { ...a, w: drag.w, h: drag.w * (a.h / a.w) };
  };

  const cls = `annot-layer ${tool === 'select' ? 'mode-select' : 'mode-draw'}${tool === 'signature' && ann.signature ? ' placing' : ''}`;
  return (
    <>
      <svg ref={svgRef} className={cls} width={viewport.width} height={viewport.height} data-testid="annot-layer"
        onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <g transform={`matrix(${viewport.transform.join(' ')})`}>
          {annots.map((a) => (editing?.annot.id === a.id ? null : (
            <Shape key={a.id} a={shown(a)} selected={a.id === selectedId} hitWidth={hitWidth}
              onDown={(e) => onAnnotDown(e, a)} onResizeDown={(e) => onResizeDown(e, a)}
              onDoubleClick={() => a.type === 'text' && tool === 'select' && ann.startText(entry.id, a, false)} />
          )))}
          {draft && <Shape a={draft} hitWidth={0} />}
        </g>
      </svg>
      {editing && <TextEditor key={editing.annot.id} annot={editing.annot} viewport={viewport}
        onCommit={(text) => ann.commitText(text)} onCancel={ann.cancelText} />}
    </>
  );
}

export { localToPdf };
