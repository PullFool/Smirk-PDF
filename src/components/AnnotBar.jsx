import {
  IconArrow, IconBox, IconDate, IconHighlight, IconPen, IconPointer, IconSign, IconText, IconTrash,
} from './icons.jsx';

export const COLORS = ['#000000', '#1a2a6c', '#d32f2f', '#2e7d32', '#ef6c00'];
export const HIGHLIGHTS = ['#ffeb3b', '#7cf27c', '#7fd8ff', '#ff9ec7'];
export const TEXT_SIZES = [8, 10, 12, 14, 18, 24, 32];
export const LINE_WIDTHS = [1, 2, 3, 5, 8];

const TOOLS = [
  { id: 'select', title: 'Select / move (Esc)', icon: IconPointer },
  { id: 'text', title: 'Add text: click on the page', icon: IconText },
  { id: 'date', title: 'Add today’s date: click on the page', icon: IconDate },
  { id: 'signature', title: 'Add a signature', icon: IconSign },
  { id: 'highlight', title: 'Highlight: drag over the area', icon: IconHighlight },
  { id: 'ink', title: 'Draw freehand', icon: IconPen },
  { id: 'rect', title: 'Box: drag', icon: IconBox },
  { id: 'arrow', title: 'Arrow: drag from tail to tip', icon: IconArrow },
];

/** Second toolbar row: annotation tools, colour and size. */
export default function AnnotBar({ tool, setTool, style, setStyle, selectedType, onDeleteSelected, onSignature }) {
  // Colour/size apply to the tool in use, or to the selected mark when selecting.
  const kind = tool === 'select' ? selectedType : tool;
  const isText = kind === 'text' || kind === 'date';
  const isHighlight = kind === 'highlight';
  const hasLine = kind === 'ink' || kind === 'rect' || kind === 'arrow';
  const palette = isHighlight ? HIGHLIGHTS : COLORS;
  const colorKey = isHighlight ? 'highlight' : 'color';

  return (
    <div className="annot-bar" data-testid="annot-bar">
      {TOOLS.map(({ id, title, icon: Icon }) => (
        <button key={id} type="button" className={`tool${tool === id ? ' active' : ''}`} title={title} aria-label={title}
          data-testid={`tool-${id}`} onClick={() => (id === 'signature' ? onSignature() : setTool(id))}>
          <Icon />
        </button>
      ))}
      {(isText || isHighlight || hasLine) && <span className="sep" />}
      {(isText || isHighlight || hasLine) && palette.map((c) => (
        <button key={c} type="button" className={`swatch${style[colorKey] === c ? ' on' : ''}`} style={{ background: c }}
          title="Colour" aria-label={`Colour ${c}`} data-testid="swatch" onClick={() => setStyle({ [colorKey]: c })} />
      ))}
      {isText && (
        <select value={style.size} onChange={(e) => setStyle({ size: Number(e.target.value) })} title="Text size" data-testid="text-size">
          {TEXT_SIZES.map((s) => <option key={s} value={s}>{s} pt</option>)}
        </select>
      )}
      {hasLine && (
        <select value={style.width} onChange={(e) => setStyle({ width: Number(e.target.value) })} title="Line width" data-testid="line-width">
          {LINE_WIDTHS.map((w) => <option key={w} value={w}>{w} pt</option>)}
        </select>
      )}
      {selectedType && (
        <>
          <span className="sep" />
          <button type="button" className="tool" title="Delete the selected mark (Delete)" aria-label="Delete mark"
            onClick={onDeleteSelected} data-testid="delete-annot"><IconTrash /></button>
        </>
      )}
      <span className="grow" />
      <span className="muted hint">
        {tool === 'select' && (selectedType ? 'Drag to move. Double-click text to edit.' : 'Click a mark to select it.')}
        {(tool === 'text' || tool === 'date') && 'Click where the text should go.'}
        {tool === 'signature' && 'Click where the signature should go.'}
        {tool === 'highlight' && 'Drag over what to highlight.'}
        {tool === 'ink' && 'Hold the mouse button and draw.'}
        {(tool === 'rect' || tool === 'arrow') && 'Drag on the page.'}
      </span>
    </div>
  );
}
