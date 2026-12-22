import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Toolbar from './components/Toolbar.jsx';
import Viewer from './components/Viewer.jsx';
import Thumbnails from './components/Thumbnails.jsx';
import SearchBar from './components/SearchBar.jsx';
import Welcome from './components/Welcome.jsx';
import UpdateCard from './components/UpdateCard.jsx';
import PasswordPrompt from './components/PasswordPrompt.jsx';
import { DefaultAppDialog, ExtractDialog, UnsavedDialog } from './components/Dialogs.jsx';
import AnnotBar from './components/AnnotBar.jsx';
import { imageToPicture } from './signature.js';
import SignatureDialog from './components/SignatureDialog.jsx';
import Tour from './components/Tour.jsx';
import { CHAPTERS } from './tour/chapters.js';
import { whatToShow } from './tour/schedule.js';
import { demoAppendix, demoDocument, demoPicture } from './tour/demo.js';
import { version as APP_VERSION } from '../package.json';
import { addAnnot, hasAnnots, removeAnnot, replaceAnnot } from './annots.js';
import { loadPdf, PasswordResponses } from './pdf.js';
import { createTextCache } from './textcache.js';
import { useSearch } from './useSearch.js';
import { preparePrint, clearPrint } from './print.js';
import { stepZoom } from './zoom.js';
import * as P from './pages.js';
import { buildDocument, buildExtract, fontCanShow, loadForWrite } from './save.js';
import { fontFile } from './fonts.js';
import {
  baseName, dirName, folderDialog, freePath, launchFiles, onCloseRequest, onOpenFile, prefs, readPath, readPicked,
  defaultPdfApp, fixTaskbarIdentity, installedFonts, openDefaultAppsSettings, readFontFile, recent, saveDialog, setTitle, systemFont, writeFile,
} from './platform.js';

let docSeq = 0;
const DEFAULT_FONT = { family: 'Arial', bold: false, italic: false, underline: false };
const DEFAULT_STYLE = { color: '#000000', highlight: '#ffeb3b', size: 12, width: 2, font: DEFAULT_FONT };
const stem = (name) => name.replace(/\.pdf$/i, '');

// Edit history: every edit stores the previous page list, so undo/redo are just moves
// between lists. `saved` is the list as last written to disk (dirty = entries !== saved).
function history(h, a) {
  switch (a.type) {
    case 'reset': return { entries: a.entries, past: [], future: [], saved: a.entries };
    case 'edit': return { ...h, entries: a.entries, past: [...h.past, h.entries].slice(-200), future: [] };
    case 'undo': return h.past.length ? { ...h, entries: h.past.at(-1), past: h.past.slice(0, -1), future: [h.entries, ...h.future] } : h;
    case 'redo': return h.future.length ? { ...h, entries: h.future[0], past: [...h.past, h.entries], future: h.future.slice(1) } : h;
    case 'saved': return { ...h, saved: h.entries };
    case 'restore': return a.hist;
    default: return h;
  }
}

export default function App() {
  const [file, setFile] = useState(null); // { id, name, path, sources: [...] }
  const [hist, dispatch] = useReducer(history, { entries: [], past: [], future: [], saved: [] });
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pwAsk, setPwAsk] = useState(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [zoom, setZoom] = useState({ mode: prefs.get('zoomMode', 'width'), value: 1 });
  const [sidebar, setSidebar] = useState(prefs.get('sidebar', true));
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusSeq, setFocusSeq] = useState(0);
  const [printing, setPrinting] = useState(null);
  const [extracting, setExtracting] = useState(null);
  const [unsavedAsk, setUnsavedAsk] = useState(null);
  const [busy, setBusy] = useState('');
  const [recentFiles, setRecentFiles] = useState(() => recent.list());
  // Annotating
  const [annotBar, setAnnotBar] = useState(prefs.get('annotBar', true));
  const [tool, setToolState] = useState('select');
  const [style, setStyleState] = useState(() => ({ ...DEFAULT_STYLE, ...prefs.get('annotStyle', {}) }));
  const [fonts, setFonts] = useState([]); // installed fonts, read when the tools are first shown
  const [annSel, setAnnSel] = useState(null);   // { entryId, annotId }
  const [editing, setEditing] = useState(null); // text being typed: { entryId, annot, isNew }
  const [signature, setSignature] = useState(null); // { src, aspect } placed by the signature tool
  const [sigAsk, setSigAsk] = useState(false);
  // Tour: { mode, chapters } while playing. The tour works on a sample document; whatever
  // was open (with its undo history) is put aside and comes back afterwards.
  const [tour, setTour] = useState(null);
  const tourStash = useRef(null);
  const viewer = useRef(null);
  const fileInput = useRef(null);
  const insertInput = useRef(null);
  const imageInput = useRef(null);
  const pendingGoTo = useRef(null);

  const dirty = !!file && !file.demo && hist.entries !== hist.saved;

  // What is on screen: the current page list plus everything needed to draw it.
  const view = useMemo(() => {
    if (!file) return null;
    const sourceSizes = file.sources.map((s) => s.sizes);
    const { entries } = hist;
    return {
      id: file.id, name: file.name, path: file.path, sources: file.sources, entries,
      sizes: entries.map((e) => P.entrySize(e, sourceSizes)),
      getText: (i) => (entries[i].blank ? Promise.resolve({ text: '' }) : file.sources[entries[i].src].getText(entries[i].page)),
    };
  }, [file, hist]);

  // Latest values for callbacks that outlive a render (dialogs, window close).
  const live = useRef({});
  live.current = { file, hist, view, dirty, page, selected, editing, opening };

  const search = useSearch(view, searchOpen ? query : '');
  const curPage = view ? Math.min(page, view.entries.length - 1) : 0;

  // Pages the page tools act on: the selected thumbnails, else the current page.
  const targets = useMemo(() => {
    if (!view) return [];
    const sel = view.entries.filter((e) => selected.has(e.id)).map((e) => e.id);
    return sel.length ? sel : [view.entries[curPage].id];
  }, [view, selected, curPage]);
  const targetPositions = () => targets.map((id) => view.entries.findIndex((e) => e.id === id));

  // ---- loading ----------------------------------------------------------------
  /** Loads one PDF with pdf.js, asking for its password if it has one. Null if cancelled. */
  const loadSource = useCallback(async (src) => {
    setOpening(src.name);
    const task = loadPdf(src.bytes);
    let cancelled = false;
    let password; // kept with the source, so saving can unlock it and lock the result again
    task.onPassword = (update, reason) => setPwAsk({
      name: src.name,
      wrong: reason === PasswordResponses.INCORRECT_PASSWORD,
      submit: (pw) => { password = pw; update(pw); },
      cancel: () => { cancelled = true; setPwAsk(null); task.destroy(); },
    });
    try {
      const pdf = await task.promise;
      const sizes = [];
      const infos = []; // what entryViewport needs to place marks without loading the page again
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const v = page.getViewport({ scale: 1 });
        sizes.push({ w: v.width, h: v.height });
        infos.push({ view: page.view, rotate: page.rotate, userUnit: page.userUnit });
      }
      return { ...src, pdf, sizes, infos, getText: createTextCache(pdf), ...(password ? { password } : {}) };
    } catch (e) {
      if (cancelled) return null;
      throw e;
    } finally {
      setPwAsk(null);
      setOpening('');
    }
  }, []);

  /** Runs fn now, or after asking what to do with unsaved changes. */
  const guard = useCallback((fn) => {
    if (live.current.dirty) setUnsavedAsk({ then: fn });
    else fn();
  }, []);

  const showDoc = useCallback((source) => {
    live.current.file?.sources.forEach((s) => s.pdf.destroy());
    setFile({ id: ++docSeq, name: source.name, path: source.path, sources: [source] });
    dispatch({ type: 'reset', entries: P.sourcePages(0, source.sizes.length) });
    setPage(0);
    setSelected(new Set());
    setQuery('');
    setSearchOpen(false);
    setAnnSel(null); setEditing(null); setToolState('select');
    if (source.path) { recent.add(source.path); setRecentFiles(recent.list()); }
  }, []);

  const openSource = useCallback((src) => guard(async () => {
    setError(''); setNotice('');
    try {
      const s = await loadSource(src);
      if (s) showDoc(s);
    } catch (e) {
      setError(`Could not open “${src.name}”: ${e?.message || e}`);
    }
  }), [guard, loadSource, showDoc]);

  const openPath = useCallback((p) => {
    try { openSource(readPath(p)); } catch (e) {
      setError(`Could not open ${p}: ${e.message}`);
      recent.remove(p); setRecentFiles(recent.list());
    }
  }, [openSource]);

  const openDialog = useCallback(() => fileInput.current?.click(), []);
  const onPicked = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires change
    if (f) openSource(await readPicked(f));
  };

  const closeDoc = useCallback(() => guard(() => {
    live.current.file?.sources.forEach((s) => s.pdf.destroy());
    setFile(null);
    dispatch({ type: 'reset', entries: [] });
    setSearchOpen(false);
    setRecentFiles(recent.list());
  }), [guard]);

  useEffect(() => {
    const [first] = launchFiles();
    if (first) openPath(first);
    return onOpenFile(openPath);
  }, [openPath]);

  // Drag and drop a PDF file anywhere in the window opens it.
  useEffect(() => {
    const over = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
    const drop = async (e) => {
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      if (!files.length) return; // a page being dragged, not a file
      const f = files.find((x) => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
      if (f) openSource(await readPicked(f));
      else setError('Only PDF files can be opened.');
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [openSource]);

  // Closing the window with unsaved changes asks first.
  useEffect(() => onCloseRequest((closeNow) => {
    if (live.current.endTour) {
      // Closing mid-tour: put the user's document back, then treat it as usual.
      const back = tourStash.current?.file;
      live.current.endTour();
      if (!(back?.file && back.hist.entries !== back.hist.saved)) { closeNow?.(); return true; }
      if (closeNow) setUnsavedAsk({ then: closeNow });
      return false;
    }
    if (!live.current.dirty) { closeNow?.(); return true; }
    if (closeNow) setUnsavedAsk({ then: closeNow });
    return false;
  }), []);

  useEffect(() => { setTitle(file ? `${dirty ? '● ' : ''}${file.name} - Smirk PDF` : 'Smirk PDF'); }, [file, dirty]);

  // ---- editing ----------------------------------------------------------------
  /** pdf-lib must be able to rewrite every source, or edits could never be saved. */
  const ensureWritable = useCallback(async (sources = live.current.file.sources) => {
    for (const s of sources) {
      s.writeCheck ??= loadForWrite(s.bytes, s.password).then(() => null, (e) => e);
      const err = await s.writeCheck;
      if (err) { setError(`“${s.name}”: ${err.message}`); return false; }
    }
    return true;
  }, []);

  const edit = useCallback(async (fn, goToAfter) => {
    if (!(await ensureWritable())) return false;
    try {
      dispatch({ type: 'edit', entries: fn(live.current.hist.entries) });
      setError('');
      if (goToAfter !== undefined) pendingGoTo.current = goToAfter;
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }, [ensureWritable]);

  useEffect(() => {
    if (pendingGoTo.current === null) return;
    const i = pendingGoTo.current;
    pendingGoTo.current = null;
    setPage(i);
    viewer.current?.goTo(i);
  }, [hist.entries]);

  const rotateTargets = (delta) => edit((l) => P.rotate(l, targets, delta));
  const removeTargets = async () => {
    const first = Math.min(...targetPositions());
    if (await edit((l) => P.remove(l, targets), Math.max(0, Math.min(first, view.entries.length - targets.length - 1)))) {
      setSelected(new Set());
    }
  };
  const insertBlankPage = () => {
    const after = Math.max(...targetPositions());
    edit((l) => P.insertBlank(l, after, view.sizes[after]), after + 1);
  };
  const insertPdf = () => insertInput.current?.click();
  const onInsertPicked = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const after = Math.max(...targetPositions());
    try {
      const s = await loadSource(await readPicked(f));
      if (!s) return;
      if (!(await ensureWritable([...live.current.file.sources, s]))) { s.pdf.destroy(); return; }
      const index = live.current.file.sources.length;
      setFile((cur) => ({ ...cur, sources: [...cur.sources, s] }));
      await edit((l) => P.insertSource(l, after, index, s.sizes.length), after + 1);
      setNotice(`Inserted ${s.sizes.length} page${s.sizes.length === 1 ? '' : 's'} from ${s.name}.`);
    } catch (err) {
      setError(`Could not insert “${f.name}”: ${err?.message || err}`);
    }
  };
  // Dragging a selected page moves the whole selection; any other page moves alone.
  const movePages = (from, before) => {
    const dragged = view.entries[from]?.id;
    if (!dragged) return;
    const ids = selected.has(dragged) ? view.entries.filter((e) => selected.has(e.id)).map((e) => e.id) : [dragged];
    edit((l) => P.move(l, ids, before));
  };

  // ---- annotations ------------------------------------------------------------
  const selectedAnnot = useMemo(() => {
    if (!annSel || !view) return null;
    return view.entries.find((e) => e.id === annSel.entryId)?.annots?.find((a) => a.id === annSel.annotId) ?? null;
  }, [annSel, view]);

  const setTool = useCallback((t) => {
    setToolState(t);
    if (t !== 'select') setAnnSel(null);
  }, []);

  const removeSelectedAnnot = () => {
    if (!selectedAnnot) return;
    edit((l) => removeAnnot(l, annSel.entryId, selectedAnnot.id));
    setAnnSel(null);
  };

  useEffect(() => { if (annotBar && file && !fonts.length) installedFonts().then(setFonts); }, [annotBar, file, fonts.length]);

  /** The font file for a text mark's font, for saving. Null: use the default (Arial). */
  const fontFor = useCallback((font) => {
    const p = fontFile(live.current.fonts ?? [], font.family, font.bold, font.italic);
    const bytes = p && readFontFile(p);
    return bytes ? { key: p, bytes } : null;
  }, []);
  live.current.fonts = fonts;
  const saveOpts = async () => {
    if (!live.current.fonts?.length) live.current.fonts = await installedFonts();
    return { fontBytes: systemFont(), fontFor };
  };

  // Colour, size and font: for the next mark, and for the selected one if there is one.
  const setStyle = (patch) => {
    if (patch.font && patch.font.family !== style.font.family) {
      // Some fonts' makers forbid putting them in documents: say so rather than save Arial.
      const f = fontFor(patch.font);
      if (f && !fontCanShow(f.bytes, '')) {
        setError(`“${patch.font.family}” cannot be used: its maker does not allow it to be put in PDF files.`);
        return;
      }
    }
    setStyleState((s) => { const n = { ...s, ...patch }; prefs.set('annotStyle', n); return n; });
    const a = selectedAnnot;
    if (tool !== 'select' || !a) return;
    const next = { ...a };
    if (a.type === 'highlight') { if (patch.highlight) next.color = patch.highlight; }
    else {
      if (patch.color && a.type !== 'image') next.color = patch.color;
      if (patch.size && a.type === 'text') next.size = patch.size;
      if (patch.font && a.type === 'text') next.font = patch.font;
      if (patch.width && a.width !== undefined) next.width = patch.width;
    }
    if (JSON.stringify(next) !== JSON.stringify(a)) edit((l) => replaceAnnot(l, annSel.entryId, next));
  };
  // With a mark selected, the bar shows that mark's colour, size and font.
  const barStyle = selectedAnnot?.type === 'text'
    ? { ...style, color: selectedAnnot.color, size: selectedAnnot.size, font: selectedAnnot.font ?? DEFAULT_FONT }
    : style;

  const ann = useMemo(() => ({
    tool, style, fonts,
    placing: signature, // the signature or picture the next click puts down
    selected: annSel,
    editing,
    select: (entryId, annotId) => setAnnSel({ entryId, annotId }),
    add: async (entryId, a, { keepTool } = {}) => {
      if (!(await edit((l) => addAnnot(l, entryId, a)))) return;
      if (!keepTool) { setToolState('select'); setAnnSel({ entryId, annotId: a.id }); }
    },
    replace: (entryId, a) => edit((l) => replaceAnnot(l, entryId, a)),
    startText: async (entryId, annot, isNew) => {
      if (!(await ensureWritable())) return;
      setAnnSel(null);
      setEditing({ entryId, annot, isNew });
    },
    commitText: (raw) => {
      const { entryId, annot, isNew } = live.current.editing;
      setEditing(null);
      const text = raw.replace(/\s+$/, '');
      if (!text.trim() && annot.cover) {
        // Edit text with every word deleted: keep the cover, so the words are gone from view.
        if (isNew) edit((l) => addAnnot(l, entryId, { ...annot, text: '' }));
        else edit((l) => replaceAnnot(l, entryId, { ...annot, text: '' }));
        setToolState('select');
        return;
      }
      if (!text.trim()) {
        if (!isNew) edit((l) => removeAnnot(l, entryId, annot.id)); // emptied: remove it
        return;
      }
      if (isNew) edit((l) => addAnnot(l, entryId, { ...annot, text }));
      else if (text !== annot.text) edit((l) => replaceAnnot(l, entryId, { ...annot, text }));
      setToolState('select');
      setAnnSel({ entryId, annotId: annot.id });
    },
    cancelText: () => setEditing(null),
  }), [tool, style, fonts, signature, annSel, editing, edit, ensureWritable]);

  const toggleAnnotBar = () => setAnnotBar((on) => {
    prefs.set('annotBar', !on);
    if (on) setTool('select');
    return !on;
  });

  // ---- tour -------------------------------------------------------------------
  const resetUi = () => {
    setExtracting(null); setSigAsk(false); setEditing(null); setToolState('select'); setAnnSel(null);
    setSelected(new Set()); setSearchOpen(false);
  };

  const startTour = useCallback((plan) => {
    if (live.current.tourOn) return;
    // Everything the tour changes in storage (zoom, tools, a demo signature) is put back.
    const saved = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); saved[k] = localStorage.getItem(k); }
    tourStash.current = { storage: saved, file: undefined };
    setTour(plan);
  }, []);

  const openTour = () => startTour({ mode: 'tour', chapters: CHAPTERS });

  const tourApi = {
    demoOpen: () => !!live.current.file?.demo,
    async openDemo() {
      if (live.current.file?.demo) return;
      const stash = tourStash.current;
      if (stash.file === undefined) stash.file = { file: live.current.file, hist: live.current.hist, page: live.current.page };
      const s = await loadSource({ name: 'Tour sample.pdf', path: null, bytes: await demoDocument() });
      setFile({ id: ++docSeq, name: 'Tour sample.pdf', path: null, sources: [s], demo: true });
      dispatch({ type: 'reset', entries: P.sourcePages(0, s.sizes.length) });
      setPage(0);
    },
    async ensureDemo() { await tourApi.openDemo(); },
    async insertDemo() {
      const s = await loadSource({ name: 'Appendix.pdf', path: null, bytes: await demoAppendix() });
      const after = live.current.hist.entries.length - 1;
      const index = live.current.file.sources.length;
      setFile((cur) => ({ ...cur, sources: [...cur.sources, s] }));
      await edit((l) => P.insertSource(l, after, index, s.sizes.length), after + 1);
    },
    resetUi,
    goTo: (i) => goTo(i),
    showAnnotBar: () => setAnnotBar(true),
    pickDemoPicture: () => { setSignature(demoPicture()); setToolState('image'); },
    showSidebar: () => setSidebar(true),
  };

  const endTour = () => {
    const stash = tourStash.current;
    tourStash.current = null;
    setTour(null);
    resetUi();
    const cur = live.current.file;
    if (cur?.demo) {
      cur.sources.forEach((s) => s.pdf.destroy());
      const back = stash?.file;
      if (back?.file) {
        setFile(back.file);
        dispatch({ type: 'restore', hist: back.hist });
        setPage(back.page);
        pendingGoTo.current = back.page;
      } else {
        setFile(null);
        dispatch({ type: 'reset', entries: [] });
      }
    }
    if (stash?.storage) {
      localStorage.clear();
      for (const [k, v] of Object.entries(stash.storage)) localStorage.setItem(k, v);
    }
    setAnnotBar(prefs.get('annotBar', true));
    setSidebar(prefs.get('sidebar', true));
    setZoom({ mode: prefs.get('zoomMode', 'width'), value: live.current.zoomValue ?? 1 });
    setStyleState((st) => ({ ...st, ...prefs.get('annotStyle', {}) }));
    prefs.set('tourSeenVersion', APP_VERSION);
    setRecentFiles(recent.list());
  };
  live.current.endTour = tour ? endTour : null;
  live.current.tourOn = !!tour;
  live.current.zoomValue = zoom.value;

  // First run: the whole tour. After an update: What's new. Waits for a file the app was
  // opened with to finish loading, so the tour can put it aside and bring it back.
  const pendingTour = useRef(whatToShow(CHAPTERS, prefs.get('tourSeenVersion', null), APP_VERSION));
  useEffect(() => {
    if (!pendingTour.current || opening || pwAsk) return undefined;
    const t = setTimeout(() => {
      if (live.current.opening || !pendingTour.current) return;
      const plan = pendingTour.current;
      pendingTour.current = null;
      startTour(plan);
    }, 500);
    return () => clearTimeout(t);
  }, [opening, pwAsk, startTour]);

  useEffect(() => { const t = setTimeout(fixTaskbarIdentity, 500); return () => clearTimeout(t); }, []);

  // First start of the installed app, after the tour: offer to become the default PDF app.
  // Asked once; Windows' own Default apps page does the rest.
  const [defaultAsk, setDefaultAsk] = useState(false);
  const defaultChecked = useRef(false);
  useEffect(() => {
    if (defaultChecked.current || tour || pendingTour.current || opening || pwAsk || prefs.get('defaultAsked', false)) return undefined;
    const t = setTimeout(async () => {
      if (defaultChecked.current || live.current.tourOn) return;
      defaultChecked.current = true;
      const { registered, isDefault } = await defaultPdfApp();
      if (registered && !isDefault) setDefaultAsk(true);
      else if (isDefault) prefs.set('defaultAsked', true);
    }, 1200);
    return () => clearTimeout(t);
  }, [tour, opening, pwAsk]);
  const answerDefault = (yes) => {
    prefs.set('defaultAsked', true);
    setDefaultAsk(false);
    if (yes) openDefaultAppsSettings();
  };

  // ---- saving -----------------------------------------------------------------
  /** Writes the document to path p. Returns true when saved. */
  const writeTo = useCallback(async (p) => {
    const { file: f, hist: h } = live.current;
    if (!(await ensureWritable())) return false;
    setBusy('Saving…');
    try {
      writeFile(p, await buildDocument(f.sources, h.entries, await saveOpts()));
      // The page list still points at the original files' bytes (kept in memory), so
      // saving again later rebuilds from those and stays correct.
      setFile((cur) => ({ ...cur, path: p, name: baseName(p) }));
      dispatch({ type: 'saved' });
      recent.add(p); setRecentFiles(recent.list());
      setNotice(`Saved ${baseName(p)}.`);
      return true;
    } catch (e) {
      setError(`Could not save: ${e.message}`);
      return false;
    } finally {
      setBusy('');
    }
  }, [ensureWritable]);

  const saveAs = useCallback(async () => {
    const f = live.current.file;
    const p = await saveDialog(f.name, f.path ? dirName(f.path) : undefined);
    return p ? writeTo(p) : false;
  }, [writeTo]);
  const save = useCallback(() => (live.current.file.path ? writeTo(live.current.file.path) : saveAs()), [writeTo, saveAs]);

  /** Writes the document to another file, but keeps working on this one (same name, same unsaved state). */
  const saveCopy = useCallback(async () => {
    const { file: f, hist: h } = live.current;
    if (!(await ensureWritable())) return;
    const p = await saveDialog(`${stem(f.name)} (copy).pdf`, f.path ? dirName(f.path) : undefined);
    if (!p) return;
    if (f.path && p.toLowerCase() === f.path.toLowerCase()) { await writeTo(p); return; } // that is just Save
    setBusy('Saving a copy…');
    try {
      writeFile(p, await buildDocument(f.sources, h.entries, await saveOpts()));
      recent.add(p); setRecentFiles(recent.list());
      setNotice(`Saved a copy as ${baseName(p)}. You are still working on ${f.name}.`);
    } catch (e) {
      setError(`Could not save a copy: ${e.message}`);
    } finally {
      setBusy('');
    }
  }, [ensureWritable, writeTo]);

  const extract = async (positions, each) => {
    setExtracting(null);
    const { file: f, view: v } = live.current;
    if (!(await ensureWritable())) return;
    const dir = f.path ? dirName(f.path) : undefined;
    try {
      if (!each) {
        const p = await saveDialog(`${stem(f.name)} (pages ${P.formatRange(positions)}).pdf`, dir);
        if (!p) return;
        setBusy('Extracting…');
        writeFile(p, await buildExtract(f.sources, positions.map((i) => v.entries[i]), await saveOpts()));
        setNotice(`Saved ${positions.length} page${positions.length === 1 ? '' : 's'} to ${baseName(p)}.`);
      } else {
        const folder = await folderDialog(dir);
        if (!folder) return;
        setBusy('Splitting…');
        for (const i of positions) {
          writeFile(freePath(folder, `${stem(f.name)} - page ${i + 1}.pdf`), await buildExtract(f.sources, [v.entries[i]], await saveOpts()));
        }
        setNotice(`Saved ${positions.length} PDF file${positions.length === 1 ? '' : 's'} to ${folder}.`);
      }
    } catch (e) {
      setError(`Could not extract: ${e.message}`);
    } finally {
      setBusy('');
    }
  };

  // ---- view -------------------------------------------------------------------
  const zoomStep = useCallback((dir) => setZoom((z) => ({ mode: 'custom', value: stepZoom(z.value, dir) })), []);
  const zoomMode = useCallback((mode) => { prefs.set('zoomMode', mode); setZoom((z) => ({ mode, value: z.value })); }, []);
  const zoomFit = useCallback((value) => setZoom((z) => (z.mode === 'custom' || z.value === value ? z : { ...z, value })), []);
  const goTo = useCallback((i) => { setPage(i); viewer.current?.goTo(i); }, []);
  const toggleSidebar = useCallback(() => setSidebar((s) => { prefs.set('sidebar', !s); return !s; }), []);
  const openSearch = useCallback(() => { setSearchOpen(true); setFocusSeq((n) => n + 1); }, []);

  // Thumbnail clicks: plain = go there; Ctrl = add/remove from the selection; Shift = range.
  const anchor = useRef(0);
  const pick = useCallback((i, e) => {
    const { view: v, selected: sel, page: cur } = live.current;
    const id = v.entries[i].id;
    if (e.shiftKey) {
      const from = Math.min(anchor.current, i), to = Math.max(anchor.current, i);
      setSelected(new Set(v.entries.slice(from, to + 1).map((x) => x.id)));
    } else if (e.ctrlKey || e.metaKey) {
      const next = new Set(sel.size ? sel : [v.entries[Math.min(cur, v.entries.length - 1)].id]);
      if (next.has(id)) next.delete(id); else next.add(id);
      setSelected(next);
      anchor.current = i;
    } else {
      setSelected(new Set());
      anchor.current = i;
    }
    goTo(i);
  }, [goTo]);
  const dragPick = useCallback((i) => {
    const { view: v, selected: sel } = live.current;
    if (!sel.has(v.entries[i].id)) setSelected(new Set([v.entries[i].id]));
  }, []);

  useEffect(() => {
    const hit = search.active;
    if (!hit) return;
    const el = viewer.current?.element()?.querySelector(`[data-page="${hit.page + 1}"]`);
    if (!el?.dataset.rendered) viewer.current?.goTo(hit.page);
  }, [search.active, search.activeSeq]);

  // ---- printing ---------------------------------------------------------------
  const print = useCallback(async () => {
    let v = live.current.view;
    if (!v) return;
    const state = { cancelled: false };
    setPrinting({ done: 0, total: v.entries.length, state });
    let flat = null;
    try {
      if (hasAnnots(v.entries)) {
        // Print exactly what Save would write: the marks drawn into the pages.
        flat = await loadPdf(await buildDocument(v.sources, v.entries, { ...(await saveOpts()), keepPassword: false })).promise;
        const sizes = [];
        for (let i = 1; i <= flat.numPages; i++) {
          const vp = (await flat.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ w: vp.width, h: vp.height });
        }
        v = { entries: P.sourcePages(0, flat.numPages), sources: [{ pdf: flat }], sizes };
      }
      const ready = await preparePrint(v, (done, total) => setPrinting({ done, total, state }), () => state.cancelled);
      if (ready) window.print();
    } catch (e) {
      setError(`Could not print: ${e.message}`);
    } finally {
      clearPrint();
      flat?.destroy();
      setPrinting(null);
    }
  }, []);

  // ---- keyboard ---------------------------------------------------------------
  const keyActions = useRef({});
  keyActions.current = { rotateTargets, removeTargets, save, saveAs, removeSelectedAnnot, selectedAnnot, tool, setTool, annSel };
  useEffect(() => {
    const onKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const inInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT';
      if (ctrl && k === 'o') { e.preventDefault(); openDialog(); return; }
      if (!live.current.file || live.current.unsavedOpen) return;
      const a = keyActions.current;
      if (ctrl && k === 's') { e.preventDefault(); if (e.shiftKey) a.saveAs(); else a.save(); }
      else if (ctrl && k === 'z' && !inInput) { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); }
      else if (ctrl && k === 'y' && !inInput) { e.preventDefault(); dispatch({ type: 'redo' }); }
      else if (ctrl && k === 'a' && !inInput) { e.preventDefault(); setSelected(new Set(live.current.view.entries.map((x) => x.id))); }
      else if (ctrl && k === 'f') { e.preventDefault(); openSearch(); }
      else if (ctrl && k === 'p') { e.preventDefault(); print(); }
      else if (ctrl && k === 'w') { e.preventDefault(); closeDoc(); }
      else if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); zoomStep(1); }
      else if (ctrl && k === '-') { e.preventDefault(); zoomStep(-1); }
      else if (ctrl && k === '0') { e.preventDefault(); zoomMode('page'); }
      else if (ctrl && k === '1') { e.preventDefault(); setZoom({ mode: 'custom', value: 1 }); }
      else if (ctrl && k === '2') { e.preventDefault(); zoomMode('width'); }
      else if (e.key === 'F4') { e.preventDefault(); toggleSidebar(); }
      else if (e.key === 'F3') { e.preventDefault(); if (e.shiftKey) search.prev(); else search.next(); }
      else if (inInput) { /* typing */ }
      else if (e.key === 'Delete') { e.preventDefault(); if (a.selectedAnnot) a.removeSelectedAnnot(); else a.removeTargets(); }
      else if (e.key === 'Escape') {
        if (a.tool !== 'select') a.setTool('select');
        else if (a.annSel) setAnnSel(null);
        else setSelected(new Set());
      }
      else if (!ctrl && (e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        goTo(e.key === 'Home' ? 0 : live.current.view.entries.length - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openDialog, openSearch, print, closeDoc, zoomStep, zoomMode, toggleSidebar, goTo, search]);
  live.current.unsavedOpen = !!unsavedAsk;

  const actions = {
    open: openDialog, save, saveCopy, undo: () => dispatch({ type: 'undo' }), redo: () => dispatch({ type: 'redo' }),
    toggleSidebar, sidebarOpen: sidebar, goTo, zoomStep, zoomMode, search: openSearch, print,
    rotate: rotateTargets, remove: removeTargets, insertBlank: insertBlankPage, insertPdf,
    extract: () => setExtracting({ range: P.formatRange(targetPositions()) }),
    toggleAnnot: toggleAnnotBar, annotOpen: annotBar, help: openTour,
  };

  return (
    <div className="app">
      <input ref={fileInput} type="file" accept=".pdf,application/pdf" hidden onChange={onPicked} data-testid="file-input" />
      <input ref={insertInput} type="file" accept=".pdf,application/pdf" hidden onChange={onInsertPicked} data-testid="insert-input" />
      <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/gif" hidden data-testid="image-input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            setSignature({ ...(await imageToPicture(f)), width: 200 });
            setTool('image');
          } catch {
            setError(`“${f.name}” is not a picture Smirk PDF can read.`);
          }
        }} />
      <Toolbar view={view} page={curPage} onHelp={openTour} zoom={zoom} targets={targets} actions={actions}
        edit={{ dirty, canUndo: hist.past.length > 0, canRedo: hist.future.length > 0 }} />
      {view && annotBar && (
        <AnnotBar tool={tool} setTool={setTool} style={barStyle} setStyle={setStyle} fonts={fonts}
          selectedType={selectedAnnot?.type ?? null} onDeleteSelected={removeSelectedAnnot}
          onSignature={() => setSigAsk(true)} onImage={() => imageInput.current?.click()} />
      )}
      {error && (
        <div className="banner error" data-testid="error" role="alert">
          {error}
          <button type="button" className="link" onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {notice && !error && (
        <div className="banner info" data-testid="notice">
          {notice}
          <button type="button" className="link" onClick={() => setNotice('')}>OK</button>
        </div>
      )}
      <main className="main">
        {view ? (
          <>
            {sidebar && <Thumbnails view={view} current={curPage} selected={selected} onPick={pick}
              onDragPick={dragPick} onMove={movePages} />}
            <div className="viewer-wrap" onPointerDown={(e) => {
              // Clicking anywhere but on a mark drops the mark selection.
              if (annSel && !e.target.closest('.annot-hit, .annot-handle')) setAnnSel(null);
            }}>
              {searchOpen && <SearchBar query={query} setQuery={setQuery} search={search} focusSeq={focusSeq}
                onClose={() => setSearchOpen(false)} />}
              <Viewer ref={viewer} key={view.id} doc={view} zoom={zoom}
                onZoomFit={zoomFit} onPageChange={setPage} onCtrlWheel={zoomStep}
                matchesByPage={search.byPage} activeId={search.active?.id} activeSeq={search.activeSeq} ann={ann} />
            </div>
          </>
        ) : (
          <Welcome recentFiles={recentFiles} onOpen={openDialog} onOpenPath={openPath}
            onForget={(p) => { recent.remove(p); setRecentFiles(recent.list()); }} />
        )}
      </main>
      {(opening || busy) && !pwAsk && <div className="overlay subtle"><div className="modal small">{busy || `Opening ${opening}…`}</div></div>}
      {pwAsk && <PasswordPrompt name={pwAsk.name} wrong={pwAsk.wrong} onSubmit={pwAsk.submit} onCancel={pwAsk.cancel} />}
      {extracting && view && <ExtractDialog count={view.entries.length} initialRange={extracting.range}
        onExtract={extract} onCancel={() => setExtracting(null)} />}
      {tour && <Tour plan={tour} version={APP_VERSION} api={tourApi} onDone={endTour} />}
      <UpdateCard version={APP_VERSION} guard={guard} hidden={!!tour} />
      {defaultAsk && !tour && <DefaultAppDialog onYes={() => answerDefault(true)} onNo={() => answerDefault(false)} />}
      {sigAsk && (
        <SignatureDialog onCancel={() => setSigAsk(false)}
          onPick={(sig) => { setSigAsk(false); setSignature(sig); setTool('signature'); }} />
      )}
      {unsavedAsk && file && (
        <UnsavedDialog name={file.name}
          onCancel={() => setUnsavedAsk(null)}
          onDiscard={() => { const { then } = unsavedAsk; setUnsavedAsk(null); dispatch({ type: 'saved' }); then(); }}
          onSave={async () => { const { then } = unsavedAsk; setUnsavedAsk(null); if (await save()) then(); }} />
      )}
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
