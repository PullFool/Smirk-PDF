import { useEffect, useState } from 'react';
import {
  IconAnnotate, IconBlankPage, IconExtract, IconFitPage, IconFitWidth, IconInsertPdf, IconOpen, IconPrint, IconRedo,
  IconRotateLeft, IconRotateRight, IconSave, IconSaveCopy, IconSearch, IconSidebar, IconTrash, IconUndo, IconZoomIn, IconZoomOut,
} from './icons.jsx';

const Btn = ({ title, onClick, active, testid, children, disabled }) => (
  <button type="button" className={`tool${active ? ' active' : ''}`} title={title} aria-label={title}
    onClick={onClick} data-testid={testid} disabled={disabled}>{children}</button>
);

export default function Toolbar({ view, page, zoom, edit, targets, actions, onHelp }) {
  const pages = view?.entries.length ?? 0;
  const [pageText, setPageText] = useState('');
  useEffect(() => { setPageText(view ? String(page + 1) : ''); }, [page, view]);
  const a = actions;

  const submitPage = (e) => {
    e.preventDefault();
    const n = parseInt(pageText, 10);
    if (n >= 1 && n <= pages) a.goTo(n - 1);
    else setPageText(String(page + 1));
    // Hand the keyboard back to the document, so Home/End/arrows work right away.
    e.currentTarget.querySelector('input').blur();
  };

  // Page tools act on the selected thumbnails, or on the current page when none are selected.
  const which = targets.length > 1 ? `${targets.length} pages` : 'page';

  return (
    <header className="toolbar">
      <Btn title="Open (Ctrl+O)" onClick={a.open} testid="open"><IconOpen /></Btn>
      {view && <>
        <Btn title="Save (Ctrl+S)" onClick={a.save} testid="save" disabled={!edit.dirty && !!view.path}><IconSave /></Btn>
        <Btn title="Save a copy as… (keeps this file open)" onClick={a.saveCopy} testid="save-copy"><IconSaveCopy /></Btn>
        <Btn title="Undo (Ctrl+Z)" onClick={a.undo} disabled={!edit.canUndo} testid="undo"><IconUndo /></Btn>
        <Btn title="Redo (Ctrl+Y)" onClick={a.redo} disabled={!edit.canRedo} testid="redo"><IconRedo /></Btn>
        <span className="sep" />
        <Btn title="Pages (F4)" onClick={a.toggleSidebar} active={a.sidebarOpen} testid="toggle-sidebar"><IconSidebar /></Btn>
        <form className="pagebox" onSubmit={submitPage}>
          <input data-testid="page-input" value={pageText} onChange={(e) => setPageText(e.target.value)}
            onFocus={(e) => e.target.select()} onBlur={() => setPageText(String(page + 1))} aria-label="Page number" />
          <span data-testid="page-count">/ {pages}</span>
        </form>
        <span className="sep" />
        <Btn title="Zoom out (Ctrl+-)" onClick={() => a.zoomStep(-1)} testid="zoom-out"><IconZoomOut /></Btn>
        <span className="zoom-label" data-testid="zoom-label">{Math.round(zoom.value * 100)}%</span>
        <Btn title="Zoom in (Ctrl+=)" onClick={() => a.zoomStep(1)} testid="zoom-in"><IconZoomIn /></Btn>
        <Btn title="Fit width (Ctrl+2)" onClick={() => a.zoomMode('width')} active={zoom.mode === 'width'} testid="fit-width"><IconFitWidth /></Btn>
        <Btn title="Fit page (Ctrl+0)" onClick={() => a.zoomMode('page')} active={zoom.mode === 'page'} testid="fit-page"><IconFitPage /></Btn>
        <span className="sep" />
        <Btn title={`Rotate ${which} left`} onClick={() => a.rotate(-90)} testid="rotate-left"><IconRotateLeft /></Btn>
        <Btn title={`Rotate ${which} right`} onClick={() => a.rotate(90)} testid="rotate-right"><IconRotateRight /></Btn>
        <Btn title={`Delete ${which} (Delete)`} onClick={a.remove} testid="delete-pages"><IconTrash /></Btn>
        <Btn title="Insert blank page after" onClick={a.insertBlank} testid="insert-blank"><IconBlankPage /></Btn>
        <Btn title="Insert pages from another PDF…" onClick={a.insertPdf} testid="insert-pdf"><IconInsertPdf /></Btn>
        <Btn title="Extract pages to a new PDF…" onClick={a.extract} testid="extract"><IconExtract /></Btn>
        <span className="sep" />
        <Btn title="Annotate: text, signature, highlight, drawing" onClick={a.toggleAnnot} active={a.annotOpen} testid="toggle-annot"><IconAnnotate /></Btn>
        <span className="grow" />
        <Btn title="Find (Ctrl+F)" onClick={a.search} testid="find"><IconSearch /></Btn>
        <Btn title="Print (Ctrl+P)" onClick={a.print} testid="print"><IconPrint /></Btn>
      </>}
      {!view && <span className="grow" />}
      <Btn title="Tutorial: how to use Smirk PDF" onClick={onHelp} testid="help"><span className="help-q">?</span></Btn>
    </header>
  );
}
