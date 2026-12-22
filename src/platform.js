// Everything that differs between NW.js (the real app) and a plain browser
// (`npm run dev`, handy for working on the UI).

/* global nw */
import { parseFontList } from './fonts.js';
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

/**
 * Writes a file without ever leaving a half-written one behind: write a temp file next
 * to it, then rename over the target.
 */
export function writeFile(p, bytes) {
  if (!isNW) { downloadInBrowser(baseName(p), bytes); return; }
  const tmp = `${p}.pdfool-tmp`;
  fs.writeFileSync(tmp, bytes);
  try {
    fs.renameSync(tmp, p);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (e.code === 'EPERM' || e.code === 'EBUSY') throw new Error(`${baseName(p)} is open in another program. Close it there and try again.`);
    throw e;
  }
}

function downloadInBrowser(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** "name.pdf" in dir, or "name (2).pdf", "name (3).pdf"… if that exists already. */
export function freePath(dir, name) {
  if (!isNW) return name;
  const ext = name.match(/\.[^.]+$/)?.[0] ?? '';
  const stem = name.slice(0, name.length - ext.length);
  let p = pathMod.join(dir, name);
  for (let n = 2; fs.existsSync(p); n++) p = pathMod.join(dir, `${stem} (${n})${ext}`);
  return p;
}

export const dirName = (p) => (isNW ? pathMod.dirname(p) : '');

// The e2e test cannot click through Windows' own dialogs, so it may answer them here.
const testAnswer = (kind) => window.__pdfoolTestDialogs?.[kind];

/** Windows "Save as" dialog. Resolves with the chosen path, or null if cancelled. */
export function saveDialog(defaultName, startDir) {
  if (testAnswer('saveAs') !== undefined) return Promise.resolve(testAnswer('saveAs'));
  if (!isNW) return Promise.resolve(defaultName);
  return chooseWith({ nwsaveas: defaultName, nwworkingdir: startDir, accept: '.pdf' }, (p) => (/\.pdf$/i.test(p) ? p : `${p}.pdf`));
}

/** Windows folder picker. Resolves with the folder, or null if cancelled. */
export function folderDialog(startDir) {
  if (testAnswer('folder') !== undefined) return Promise.resolve(testAnswer('folder'));
  if (!isNW) return Promise.resolve('');
  return chooseWith({ nwdirectory: '', nwworkingdir: startDir }, (p) => p);
}

function chooseWith(attrs, finish) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) input.setAttribute(k, v);
    input.addEventListener('change', () => resolve(input.value ? finish(input.value) : null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

/**
 * Lets the app stop the window from closing (unsaved changes). The handler gets a
 * function that really closes the window.
 */
export function onCloseRequest(handler) {
  if (!isNW) {
    const h = (e) => { if (handler(null) === false) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }
  const win = nw.Window.get();
  const h = () => handler(() => win.close(true));
  win.on('close', h);
  return () => win.removeListener('close', h);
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

/**
 * Bytes of a TrueType font that covers more than Western text (₱, ñ, accents…), for text
 * added to pages. Null when not running as the desktop app or the font is missing; saving
 * then falls back to Helvetica.
 */
let fontCache;
export function systemFont() {
  if (fontCache !== undefined) return fontCache;
  fontCache = null;
  if (!isNW) return fontCache;
  const dir = pathMod.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
  for (const name of ['arial.ttf', 'segoeui.ttf']) {
    try { fontCache = new Uint8Array(fs.readFileSync(pathMod.join(dir, name))); break; } catch { /* try the next */ }
  }
  return fontCache;
}

/**
 * The fonts installed in Windows (both for everyone and for this user), as families with
 * their style files (fonts.js). Read once from the registry, through PowerShell so names
 * in any language come through intact. Outside the desktop app: just Arial, no files.
 */
let fontList;
const FONT_SCRIPT = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '$o = @()',
  "foreach ($h in 'HKLM:', 'HKCU:') {",
  "  $k = Get-Item \"$h\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\" -ErrorAction SilentlyContinue",
  '  if ($k) { foreach ($n in $k.GetValueNames()) { $o += ,@($n, [string]$k.GetValue($n)) } }',
  '}',
  'ConvertTo-Json -Compress -InputObject $o',
].join('\n');
export function installedFonts() {
  const arialOnly = [{ family: 'Arial', files: {} }];
  if (!isNW) return Promise.resolve(arialOnly);
  fontList ??= new Promise((resolve) => {
    let out = '';
    const child = req('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', FONT_SCRIPT], { windowsHide: true });
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => resolve(arialOnly));
    child.on('exit', () => {
      try {
        const dir = pathMod.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
        const list = parseFontList(JSON.parse(out), dir, pathMod.join);
        resolve(list.length ? list : arialOnly);
      } catch {
        resolve(arialOnly);
      }
    });
  });
  return fontList;
}

// ---- taskbar identity ------------------------------------------------------------
// NW.js gives its window a generated AppUserModelID (nwjs._nwjs_<hash>.<profile>.Default)
// that no shortcut carries, so Windows cannot find an icon for the taskbar button and
// shows a blank page. Giving the window a fixed ID, the same one the installer puts on
// its shortcuts (installer.iss), plus our exe as the relaunch icon, fixes the button and
// pinning. Done from PowerShell because it needs the Windows shell API; input comes in
// through environment variables, never pasted into the script.
export const APP_USER_MODEL_ID = 'PullFool.SmirkPDF';
const TASKBAR_SCRIPT = `
$src = @'
using System; using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential, Pack = 4)] public struct PKEY { public Guid fmtid; public uint pid; }
[StructLayout(LayoutKind.Explicit, Size = 24)] public struct PV { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPS { int GetCount(out uint c); int GetAt(uint i, out PKEY k); int GetValue(ref PKEY k, out PV v); int SetValue(ref PKEY k, ref PV v); int Commit(); }
public static class SmirkTaskbar {
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid riid, out IPS s);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  static void Set(IPS s, uint pid, string val) {
    PKEY k = new PKEY(); k.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); k.pid = pid;
    PV v = new PV(); v.vt = 31; v.p = Marshal.StringToCoTaskMemUni(val); s.SetValue(ref k, ref v); }
  public static int Apply(uint procId, string id, string exe, string name) {
    int n = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (p == procId && IsWindowVisible(h)) { Guid g = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"); IPS s;
        if (SHGetPropertyStoreForWindow(h, ref g, out s) == 0) {
          Set(s, 2, "\\"" + exe + "\\""); Set(s, 4, name); Set(s, 3, exe + ",0"); Set(s, 5, id); n++; } }
      return true; }, IntPtr.Zero);
    return n; } }
'@
Add-Type -TypeDefinition $src
$n = 0
foreach ($p in Get-Process | Where-Object { $_.Path -eq $env:SMIRK_EXE }) { $n += [SmirkTaskbar]::Apply([uint32]$p.Id, $env:SMIRK_AUMID, $env:SMIRK_EXE, 'Smirk PDF') }
$n`;

/** Sets the taskbar identity of our window (installed or portable app only). */
export function fixTaskbarIdentity() {
  if (!isNW || process.platform !== 'win32') return;
  if (pathMod.basename(process.execPath).toLowerCase() !== 'smirk pdf.exe') return; // dev: nw.exe
  const encoded = btoa(String.fromCharCode(...new Uint8Array(new Uint16Array([...TASKBAR_SCRIPT].map((c) => c.charCodeAt(0))).buffer)));
  const child = req('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    windowsHide: true,
    env: { ...process.env, SMIRK_EXE: process.execPath, SMIRK_AUMID: APP_USER_MODEL_ID },
  });
  child.on('error', () => {}); // only the icon would stay blank
}

// ---- default PDF app -------------------------------------------------------------
// Windows does not let an app make itself the default; it can only send the user to the
// Default apps page. The installer registers Smirk PDF (installer.iss), so these keys say
// whether it is installed and whether the user already chose it for .pdf.
const REG_APP = 'HKCU\\Software\\RegisteredApplications';
const REG_CHOICE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoice';
const regQuery = (key, value) => new Promise((resolve) => {
  let out = '';
  const child = req('child_process').spawn('reg.exe', ['query', key, '/v', value], { windowsHide: true });
  child.stdout.on('data', (d) => { out += d; });
  child.on('error', () => resolve(null));
  child.on('exit', (code) => resolve(code === 0 ? out : null));
});

/** { registered, isDefault }: registered is false when not installed (dev, portable zip). */
export async function defaultPdfApp() {
  const test = window.__pdfoolTestDefault;
  if (test) return test;
  if (!isNW) return { registered: false, isDefault: false };
  const [app, choice] = await Promise.all([regQuery(REG_APP, 'Smirk PDF'), regQuery(REG_CHOICE, 'ProgId')]);
  return { registered: !!app, isDefault: /SmirkPDF\.Document|Smirk PDF\.exe/i.test(choice ?? '') };
}

/** Opens Windows' Default apps page at Smirk PDF (Windows 11), or the list (Windows 10). */
export function openDefaultAppsSettings() {
  const url = 'ms-settings:defaultapps?registeredAppUser=Smirk%20PDF';
  if (window.__pdfoolOpened) window.__pdfoolOpened.push(url);
  else if (isNW) nw.Shell.openExternal(url);
}

/** Bytes of a font file, or null if it cannot be read. */
export function readFontFile(p) {
  try { return isNW ? new Uint8Array(fs.readFileSync(p)) : null; } catch { return null; }
}
