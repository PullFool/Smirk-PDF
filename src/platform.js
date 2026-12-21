// Everything that differs between NW.js (the real app) and a plain browser
// (`npm run dev`, handy for working on the UI).

/* global nw */
const isNW = typeof nw !== 'undefined';
const req = isNW ? window.require : null;
const fs = isNW ? req('fs') : null;
const pathMod = isNW ? req('path') : null;

export const baseName = (p) => p.split(/[\\/]/).pop();

/** Reads a file the user picked or dropped. Returns { name, path, bytes }. */
export async function readPicked(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // NW.js adds the real path to File objects; a browser does not.
  return { name: file.name, path: file.path || null, bytes };
}

/** Reads a file by path (NW.js only). */
export function readPath(p) {
  if (!isNW) throw new Error('Opening by path needs the desktop app');
  return { name: baseName(p), path: p, bytes: new Uint8Array(fs.readFileSync(p)) };
}

export const fileExists = (p) => isNW && fs.existsSync(p);

/**
 * PDFs passed on the command line ("Open with", double-click once the installer
 * registers .pdf). With `nw .` the first argument is the app folder, so we keep
 * only arguments that end in .pdf and exist.
 */
export function launchFiles() {
  if (!isNW) return [];
  return nw.App.argv.filter((a) => /\.pdf$/i.test(a) && fs.existsSync(a)).map((a) => pathMod.resolve(a));
}

/**
 * NW.js runs one instance: opening another PDF while the app runs sends its command
 * line here instead of starting a second app.
 */
export function onOpenFile(cb) {
  if (!isNW) return () => {};
  const handler = (cmdline) => {
    const m = String(cmdline).match(/"([^"]+\.pdf)"|(\S+\.pdf)\s*$/i);
    const p = m?.[1] || m?.[2];
    if (p && fs.existsSync(p)) {
      cb(p);
      const win = nw.Window.get();
      win.restore();
      win.focus();
    }
  };
  nw.App.on('open', handler);
  return () => nw.App.removeListener('open', handler);
}

export function setTitle(t) {
  document.title = t;
  if (isNW) nw.Window.get().title = t;
}

// Recent files: paths only, newest first. Kept in localStorage (app data folder).
const RECENT_KEY = 'recent-files';
const RECENT_MAX = 10;
export const recent = {
  list() {
    try {
      const all = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return isNW ? all.filter((r) => fs.existsSync(r.path)) : all;
    } catch { return []; }
  },
  add(p) {
    if (!p) return;
    const list = recent.list().filter((r) => r.path.toLowerCase() !== p.toLowerCase());
    list.unshift({ path: p, name: baseName(p), at: Date.now() });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  },
  remove(p) {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent.list().filter((r) => r.path !== p)));
  },
};

export const prefs = {
  get: (k, d) => {
    try { const v = localStorage.getItem(`pref:${k}`); return v === null ? d : JSON.parse(v); } catch { return d; }
  },
  set: (k, v) => localStorage.setItem(`pref:${k}`, JSON.stringify(v)),
};
