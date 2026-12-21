import { useCallback, useEffect, useRef, useState } from 'react';
import Toolbar from './components/Toolbar.jsx';
import Viewer from './components/Viewer.jsx';
import Thumbnails from './components/Thumbnails.jsx';
import SearchBar from './components/SearchBar.jsx';
import Welcome from './components/Welcome.jsx';
import PasswordPrompt from './components/PasswordPrompt.jsx';
import { loadPdf, PasswordResponses } from './pdf.js';
import { createTextCache } from './textcache.js';
import { useSearch } from './useSearch.js';
import { preparePrint, clearPrint } from './print.js';
import { stepZoom } from './zoom.js';
import { launchFiles, onOpenFile, prefs, readPath, readPicked, recent, setTitle } from './platform.js';

let docSeq = 0;

export default function App() {
  const [doc, setDoc] = useState(null);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const [pwAsk, setPwAsk] = useState(null);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState({ mode: prefs.get('zoomMode', 'width'), value: 1 });
  const [sidebar, setSidebar] = useState(prefs.get('sidebar', true));
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusSeq, setFocusSeq] = useState(0);
  const [printing, setPrinting] = useState(null);
  const [recentFiles, setRecentFiles] = useState(() => recent.list());
  const viewer = useRef(null);
  const docRef = useRef(null);
  const search = useSearch(doc, searchOpen ? query : '');

  // ---- opening files ----------------------------------------------------------
  const openSource = useCallback(async (src) => {
    setError('');
    setOpening(src.name);
    const task = loadPdf(src.bytes);
    let cancelled = false;
    task.onPassword = (update, reason) => setPwAsk({
      name: src.name,
      wrong: reason === PasswordResponses.INCORRECT_PASSWORD,
      submit: (pw) => update(pw),
      cancel: () => { cancelled = true; setPwAsk(null); task.destroy(); },
    });
    try {
      const pdf = await task.promise;
      setPwAsk(null);
      const sizes = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const v = (await pdf.getPage(i)).getViewport({ scale: 1 });
        sizes.push({ w: v.width, h: v.height });
      }
      docRef.current?.pdf.destroy();
      const next = { ...src, id: ++docSeq, pdf, sizes, getText: createTextCache(pdf) };
      docRef.current = next;
      setDoc(next);
      setPage(0);
      setQuery('');
      setSearchOpen(false);
      if (src.path) { recent.add(src.path); setRecentFiles(recent.list()); }
    } catch (e) {
      if (!cancelled) setError(`Could not open “${src.name}”: ${e?.message || e}`);
    } finally {
      setOpening('');
    }
  }, []);

  const openPath = useCallback((p) => {
    try { openSource(readPath(p)); } catch (e) {
      setError(`Could not open ${p}: ${e.message}`);
      recent.remove(p); setRecentFiles(recent.list());
    }
  }, [openSource]);

  const fileInput = useRef(null);
  const openDialog = useCallback(() => fileInput.current?.click(), []);
  const onPicked = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires change
    if (file) openSource(await readPicked(file));
  };

  const closeDoc = useCallback(() => {
    docRef.current?.pdf.destroy();
    docRef.current = null;
    setDoc(null);
    setSearchOpen(false);
    setRecentFiles(recent.list());
  }, []);

  // Files from the command line, and files opened while we are already running.
  useEffect(() => {
    const [first] = launchFiles();
    if (first) openPath(first);
    return onOpenFile(openPath);
  }, [openPath]);

  // Drag and drop anywhere in the window.
  useEffect(() => {
    const over = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
    const drop = async (e) => {
      e.preventDefault();
      const file = [...(e.dataTransfer?.files ?? [])].find((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
      if (file) openSource(await readPicked(file));
      else if (e.dataTransfer?.files?.length) setError('Only PDF files can be opened.');
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [openSource]);

  useEffect(() => { setTitle(doc ? `${doc.name} - PDFool` : 'PDFool'); }, [doc]);

  // ---- view -------------------------------------------------------------------
  const zoomStep = useCallback((dir) => setZoom((z) => ({ mode: 'custom', value: stepZoom(z.value, dir) })), []);
  const zoomMode = useCallback((mode) => { prefs.set('zoomMode', mode); setZoom((z) => ({ mode, value: z.value })); }, []);
  const zoomFit = useCallback((value) => setZoom((z) => (z.mode === 'custom' || z.value === value ? z : { ...z, value })), []);
  const goTo = useCallback((i) => { setPage(i); viewer.current?.goTo(i); }, []);
  const toggleSidebar = useCallback(() => setSidebar((s) => { prefs.set('sidebar', !s); return !s; }), []);
  const openSearch = useCallback(() => { setSearchOpen(true); setFocusSeq((n) => n + 1); }, []);

  // A search hit on a page that is not drawn yet: bring that page into view first;
  // the page then scrolls the hit itself to the middle once its text is ready.
  useEffect(() => {
    const hit = search.active;
    if (!hit) return;
    const el = viewer.current?.element()?.querySelector(`[data-page="${hit.page + 1}"]`);
    if (!el?.dataset.rendered) viewer.current?.goTo(hit.page);
  }, [search.active, search.activeSeq]);

  // ---- printing ---------------------------------------------------------------
  const print = useCallback(async () => {
    const d = docRef.current;
    if (!d) return;
    const state = { cancelled: false };
    setPrinting({ done: 0, total: d.sizes.length, state });
    try {
      const ready = await preparePrint(d.pdf, (done, total) => setPrinting({ done, total, state }), () => state.cancelled);
      if (ready) window.print();
    } catch (e) {
      setError(`Could not print: ${e.message}`);
    } finally {
      clearPrint();
      setPrinting(null);
    }
  }, []);

  // ---- keyboard ---------------------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ctrl && k === 'o') { e.preventDefault(); openDialog(); return; }
      if (!docRef.current) return;
      if (ctrl && k === 'f') { e.preventDefault(); openSearch(); }
      else if (ctrl && k === 'p') { e.preventDefault(); print(); }
      else if (ctrl && k === 'w') { e.preventDefault(); closeDoc(); }
      else if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); zoomStep(1); }
      else if (ctrl && k === '-') { e.preventDefault(); zoomStep(-1); }
      else if (ctrl && k === '0') { e.preventDefault(); zoomMode('page'); }
      else if (ctrl && k === '1') { e.preventDefault(); setZoom({ mode: 'custom', value: 1 }); }
      else if (ctrl && k === '2') { e.preventDefault(); zoomMode('width'); }
      else if (e.key === 'F4') { e.preventDefault(); toggleSidebar(); }
      else if (e.key === 'F3') { e.preventDefault(); if (e.shiftKey) search.prev(); else search.next(); }
      else if (!ctrl && e.target.tagName !== 'INPUT' && (e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        goTo(e.key === 'Home' ? 0 : docRef.current.sizes.length - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openDialog, openSearch, print, closeDoc, zoomStep, zoomMode, toggleSidebar, goTo, search]);

  return (
    <div className="app">
      <input ref={fileInput} type="file" accept=".pdf,application/pdf" hidden onChange={onPicked} data-testid="file-input" />
      <Toolbar doc={doc} page={page} zoom={zoom} onOpen={openDialog} onSidebar={toggleSidebar} sidebarOpen={sidebar}
        onGoTo={goTo} onZoomStep={zoomStep} onZoomMode={zoomMode} onSearch={openSearch} onPrint={print} />
      {error && (
        <div className="banner error" data-testid="error" role="alert">
          {error}
          <button type="button" className="link" onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      <main className="main">
        {doc ? (
          <>
            {sidebar && <Thumbnails doc={doc} current={page} onSelect={goTo} />}
            <div className="viewer-wrap">
              {searchOpen && <SearchBar query={query} setQuery={setQuery} search={search} focusSeq={focusSeq}
                onClose={() => setSearchOpen(false)} />}
              <Viewer ref={viewer} key={doc.id} doc={doc} zoom={zoom}
                onZoomFit={zoomFit} onPageChange={setPage} onCtrlWheel={zoomStep}
                matchesByPage={search.byPage} activeId={search.active?.id} activeSeq={search.activeSeq} />
            </div>
          </>
        ) : (
          <Welcome recentFiles={recentFiles} onOpen={openDialog} onOpenPath={openPath}
            onForget={(p) => { recent.remove(p); setRecentFiles(recent.list()); }} />
        )}
      </main>
      {opening && !pwAsk && <div className="overlay subtle"><div className="modal small">Opening {opening}…</div></div>}
      {pwAsk && <PasswordPrompt name={pwAsk.name} wrong={pwAsk.wrong} onSubmit={pwAsk.submit} onCancel={pwAsk.cancel} />}
      {printing && (
        <div className="overlay">
          <div className="modal small" data-testid="print-progress">
            <p>Preparing to print… {printing.done} / {printing.total}</p>
            <button type="button" onClick={() => { printing.state.cancelled = true; }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
