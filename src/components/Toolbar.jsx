import { useEffect, useState } from 'react';
import { IconFitPage, IconFitWidth, IconOpen, IconPrint, IconSearch, IconSidebar, IconZoomIn, IconZoomOut } from './icons.jsx';

const Btn = ({ title, onClick, active, testid, children, disabled }) => (
  <button type="button" className={`tool${active ? ' active' : ''}`} title={title} aria-label={title}
    onClick={onClick} data-testid={testid} disabled={disabled}>{children}</button>
);

export default function Toolbar({ doc, page, zoom, onOpen, onSidebar, sidebarOpen, onGoTo, onZoomStep, onZoomMode, onSearch, onPrint }) {
  const pages = doc?.sizes.length ?? 0;
  const [pageText, setPageText] = useState('');
  useEffect(() => { setPageText(doc ? String(page + 1) : ''); }, [page, doc]);

  const submitPage = (e) => {
    e.preventDefault();
    const n = parseInt(pageText, 10);
    if (n >= 1 && n <= pages) onGoTo(n - 1);
    else setPageText(String(page + 1));
    // Hand the keyboard back to the document, so Home/End/arrows work right away.
    e.currentTarget.querySelector('input').blur();
  };

  return (
    <header className="toolbar">
      <Btn title="Open (Ctrl+O)" onClick={onOpen} testid="open"><IconOpen /></Btn>
      {doc && <>
        <Btn title="Pages (F4)" onClick={onSidebar} active={sidebarOpen} testid="toggle-sidebar"><IconSidebar /></Btn>
        <span className="sep" />
        <form className="pagebox" onSubmit={submitPage}>
          <input data-testid="page-input" value={pageText} onChange={(e) => setPageText(e.target.value)}
            onFocus={(e) => e.target.select()} onBlur={() => setPageText(String(page + 1))} aria-label="Page number" />
          <span data-testid="page-count">/ {pages}</span>
        </form>
        <span className="sep" />
        <Btn title="Zoom out (Ctrl+-)" onClick={() => onZoomStep(-1)} testid="zoom-out"><IconZoomOut /></Btn>
        <span className="zoom-label" data-testid="zoom-label">{Math.round(zoom.value * 100)}%</span>
        <Btn title="Zoom in (Ctrl+=)" onClick={() => onZoomStep(1)} testid="zoom-in"><IconZoomIn /></Btn>
        <Btn title="Fit width (Ctrl+2)" onClick={() => onZoomMode('width')} active={zoom.mode === 'width'} testid="fit-width"><IconFitWidth /></Btn>
        <Btn title="Fit page (Ctrl+0)" onClick={() => onZoomMode('page')} active={zoom.mode === 'page'} testid="fit-page"><IconFitPage /></Btn>
        <span className="grow" />
        <Btn title="Find (Ctrl+F)" onClick={onSearch} testid="find"><IconSearch /></Btn>
        <Btn title="Print (Ctrl+P)" onClick={onPrint} testid="print"><IconPrint /></Btn>
      </>}
    </header>
  );
}
