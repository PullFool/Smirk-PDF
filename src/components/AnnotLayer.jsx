import { useEffect, useRef, useState } from 'react';
import {
  annotId, arrowHead, axes, localToPdf, pdfToLocal, simplify, textLines, translate, TEXT_LINE, UNDERLINE_OFFSET, UNDERLINE_THICKNESS,
} from '../annots.js';
import { HIGHLIGHT_OPACITY } from '../save.js';
import { dominantColor, guessFont, hitItem, inkColor, itemBox, itemCorners, replacementFor } from '../textedit.js';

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

/** A text or image annotation's box in its local frame (text: including any cover). */
function boxOf(a) {
  if (a.type === 'image') return { x: 0, y: 0, w: a.w, h: a.h };
  const w = textWidth(a), h = textHeight(a);
  if (!a.cover) return { x: 0, y: 0, w, h };
  const c = a.cover;
  const x = Math.min(0, c.x0), y = Math.min(0, c.y0);
  return { x, y, w: Math.max(w, c.x1) - x, h: Math.max(h, c.y1) - y };
}

/** Edit text's cover: hides the page's own words (drawn in the mark's frame). */
const Cover = ({ c }) => <rect x={c.x0} y={c.y0} width={c.x1 - c.x0} height={c.y1 - c.y0} fill={c.color} data-cover="" />;

/** RGB of the page picture at PDF points (for matching the paper and ink colours). */
function sampleColors(canvas, viewport, points) {
  if (!canvas) return [];
  const ctx = canvas.getContext('2d');
  const k = canvas.width / viewport.width;
  const out = [];
  for (const [px, py] of points) {
    const [vx, vy] = viewport.convertToViewportPoint(px, py);
    const x = Math.round(vx * k), y = Math.round(vy * k);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
    const d = ctx.getImageData(x, y, 1, 1).data;
    out.push([d[0], d[1], d[2]]);
  }
  return out;
}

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
      const { x: bx, y: by, w, h } = boxOf(a);
      return (
        <g transform={`translate(${a.x} ${a.y}) rotate(${a.rot}) scale(1 -1)`} data-annot={a.type}>
          {a.cover && <Cover c={a.cover} />}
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
          <rect {...hit} x={bx} y={by} width={w} height={h} fill="transparent" />
          {selected && <rect {...outline} x={bx - 2} y={by - 2} width={w + 4} height={h + 4} />}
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

/**
 * Shown while editing the page's own text: the result is a best match, not a perfect one,
 * and the user should know that before saving. Sits above the line (below it near the top).
 */
function EditWarning({ annot, viewport }) {
  const [left, top] = viewport.convertToViewportPoint(annot.x, annot.y);
  const below = top < 70;
  const lineHeight = annot.size * viewport.scale * TEXT_LINE;
  return (
    <div className={`edit-warning${below ? ' below' : ''}`} data-testid="edit-warning" role="status"
      style={{ left: Math.max(4, left), top: below ? top + lineHeight + 6 : top - 6 }}>
      <strong>Heads up:</strong> the new text may not match the original exactly (font, spacing or
      position), and text Smirk PDF cannot safely remove stays hidden under the cover. Check the page
      before you save.
    </div>
  );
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
      style={{
        left, top, fontSize: annot.size * viewport.scale, color: annot.color, lineHeight: TEXT_LINE, ...fontCss(annot),
        textDecoration: annot.font?.underline ? 'underline' : 'none',
        ...(annot.cover ? { background: annot.cover.color } : {}),
      }}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation(); // typing must not trigger page shortcuts (Delete, Home…)
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        // Enter finishes (as people expect); Shift+Enter starts a new line.
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); finish(true); }
      }} />
  );
}

/**
 * The marks on one page, and the mouse handling for adding, selecting, moving and
 * resizing them. Everything is stored in PDF space; `viewport` converts.
 */
export default function AnnotLayer({ entry, viewport, ann, pageText }) {
  const svgRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [textInfo, setTextInfo] = useState(null); // the page's own text, for Edit text
  const [hover, setHover] = useState(-1);         // which line Edit text would take
  const [drag, setDrag] = useState(null); // { id, mode: 'move' | 'resize', start, dx, dy, w }
  const { tool } = ann;
  const annots = entry.annots ?? [];
  const selectedId = ann.selected?.entryId === entry.id ? ann.selected.annotId : null;
  const editing = ann.editing?.entryId === entry.id ? ann.editing : null;
  const hitWidth = 10 / viewport.scale; // ~10 px easy-to-grab band around thin lines

  useEffect(() => {
    if (tool !== 'edittext' || !pageText || textInfo) return undefined;
    let live = true;
    pageText.content().then((c) => { if (live) setTextInfo(c); }, () => {});
    return () => { live = false; };
  }, [tool, pageText, textInfo]);
  useEffect(() => { if (tool !== 'edittext') setHover(-1); }, [tool]);

  /** Edit text: replace the clicked line with a text mark over a cover. */
  const editTextAt = async (p) => {
    if (!pageText) return;
    const content = textInfo ?? (await pageText.content());
    const i = hitItem(content.items, content.styles, p);
    if (i < 0) return;
    const item = content.items[i];
    const style = content.styles[item.fontName];
    const font = guessFont(pageText.fontName(item.fontName), style?.fontFamily, ann.fonts ?? []);
    const draftMark = replacementFor(item, style, { id: annotId(), font });
    // Paper colour: just outside the cover. Ink colour: the dark pixels inside the line.
    const c = draftMark.cover;
    const ring = [];
    for (let t = 0; t <= 1; t += 0.1) {
      const x = c.x0 - 2 + (c.x1 - c.x0 + 4) * t;
      ring.push(localToPdf(draftMark, x, c.y0 - 2), localToPdf(draftMark, x, c.y1 + 2));
    }
    const box = itemBox(item, style);
    const inside = [];
    for (let fx = 0.05; fx < 1; fx += 0.06) {
      for (let fy = 0.2; fy < 0.9; fy += 0.15) {
        const along = box.width * fx, up = box.ascent * fy;
        inside.push([box.origin[0] + box.dir[0] * along + box.up[0] * up, box.origin[1] + box.dir[1] * along + box.up[1] * up]);
      }
    }
    const canvas = pageText.canvas();
    const paper = dominantColor(sampleColors(canvas, viewport, ring));
    const mark = { ...draftMark, cover: { ...c, color: paper }, color: inkColor(sampleColors(canvas, viewport, inside), paper) };
    ann.startText(entry.id, mark, true);
  };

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
    if (tool === 'edittext') {
      editTextAt([x, y]);
      return;
    }
    if (tool === 'text' || tool === 'date') {
      ann.startText(entry.id, { id: annotId(), type: 'text', x, y, rot, size: style.size, color: style.color, font: { ...style.font }, text: tool === 'date' ? today() : '' }, true);
      return;
    }
    if (tool === 'signature' || tool === 'image') {
      if (!ann.placing) return;
      const w = ann.placing.width ?? 160, h = w * ann.placing.aspect;
      const { u, v } = axes(rot);
      // Centre the picture on the click.
      const a = { id: annotId(), type: 'image', rot, w, h, src: ann.placing.src, x: x - (u[0] * w + v[0] * h) / 2, y: y - (u[1] * w + v[1] * h) / 2 };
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
    if (tool === 'edittext' && textInfo) {
      const i = hitItem(textInfo.items, textInfo.styles, toPdf(e));
      if (i !== hover) setHover(i);
      return;
    }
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

  const placing = (tool === 'signature' || tool === 'image') && ann.placing;
  const cls = `annot-layer ${tool === 'select' ? 'mode-select' : 'mode-draw'}${placing ? ' placing' : ''}${tool === 'edittext' ? ' mode-edit' : ''}`;
  const hoverItem = tool === 'edittext' && hover >= 0 && textInfo?.items[hover];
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
          {editing?.annot.cover && (
            <g transform={`translate(${editing.annot.x} ${editing.annot.y}) rotate(${editing.annot.rot}) scale(1 -1)`}>
              <Cover c={editing.annot.cover} />
            </g>
          )}
          {hoverItem && (
            <polygon className="edit-hover" data-testid="edit-hover"
              points={itemCorners(itemBox(hoverItem, textInfo.styles[hoverItem.fontName])).map((pt) => pt.join(',')).join(' ')} />
          )}
        </g>
      </svg>
      {editing && <TextEditor key={editing.annot.id} annot={editing.annot} viewport={viewport}
        onCommit={(text) => ann.commitText(text)} onCancel={ann.cancelText} />}
      {editing?.annot.cover && <EditWarning annot={editing.annot} viewport={viewport} />}
    </>
  );
}

export { localToPdf };
