// Self-update for the installed Windows app (see update.js for what is trusted and why).
// Finds a newer signed release on GitHub, downloads its installer, checks it against the
// signed SHA-256, then runs it silently and quits; the installer starts the app again
// when it is done (installer.iss).

/* global nw */
import { checkForUpdate } from './update.js';

const isNW = typeof nw !== 'undefined';
const node = (m) => window.require(m);

/** HTTPS GET following redirects (GitHub sends downloads on to its file host). */
export function request(url, https, redirects = 5) {
  return new Promise((resolve, reject) => {
    if (!url.startsWith('https://')) { reject(new Error('Updates are only fetched over HTTPS')); return; }
    const req = https.get(url, { headers: { 'User-Agent': 'SmirkPDF-updater' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (!redirects) { reject(new Error('Too many redirects')); return; }
        resolve(request(new URL(res.headers.location, url).href, https, redirects - 1));
        return;
      }
      resolve({ status: res.statusCode, stream: res });
    });
    req.setTimeout(30000, () => req.destroy(new Error('Update server did not answer')));
    req.on('error', reject);
  });
}

/** Text of a URL, or null when it does not exist (no release yet). */
async function getText(url, https) {
  const { status, stream } = await request(url, https);
  if (status === 404) { stream.resume(); return null; }
  if (status !== 200) { stream.resume(); throw new Error(`Update check failed (${status})`); }
  let text = '';
  for await (const chunk of stream) {
    text += chunk;
    if (text.length > 64 * 1024) throw new Error('Update manifest is too large');
  }
  return text;
}

/**
 * Only the installed app updates itself: `nw .` during development, or the portable zip,
 * would end up with an installed copy next to it instead.
 */
export function canSelfUpdate() {
  if (!isNW || process.platform !== 'win32') return false;
  const path = node('path');
  return path.basename(process.execPath).toLowerCase() === 'smirk pdf.exe'
    && node('fs').existsSync(path.join(path.dirname(process.execPath), 'unins000.exe'));
}

export function findUpdate(currentVersion) {
  if ('__pdfoolTestUpdate' in window) return Promise.resolve(window.__pdfoolTestUpdate); // e2e
  if (!canSelfUpdate()) return Promise.resolve(null);
  const https = node('https');
  return checkForUpdate({ currentVersion, get: (u) => getText(u, https), crypto: node('crypto') });
}

/**
 * Downloads to %TEMP%\smirk-pdf-update and verifies it. Resolves the installer's path.
 * deps (for tests): { fs, path, crypto, https, dir }
 */
export async function download(update, onProgress = () => {}, deps = {}) {
  if (typeof window !== 'undefined' && window.__pdfoolTestDownload) { onProgress(1); return window.__pdfoolTestDownload; } // e2e
  const fs = deps.fs ?? node('fs');
  const path = deps.path ?? node('path');
  const crypto = deps.crypto ?? node('crypto');
  const https = deps.https ?? node('https');
  const dir = deps.dir ?? path.join(node('os').tmpdir(), 'smirk-pdf-update');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, update.file);
  const part = `${file}.part`;

  const { status, stream } = await request(update.url, https);
  if (status !== 200) { stream.resume(); throw new Error(`Download failed (${status})`); }
  const hash = crypto.createHash('sha256');
  const out = fs.openSync(part, 'w');
  let got = 0;
  try {
    for await (const chunk of stream) {
      got += chunk.length;
      if (got > update.size) throw new Error('Download is larger than the release says');
      hash.update(chunk);
      fs.writeSync(out, chunk);
      onProgress(got / update.size);
    }
  } catch (e) {
    stream.destroy?.();
    fs.closeSync(out);
    fs.rmSync(part, { force: true });
    throw e;
  }
  fs.closeSync(out);
  if (got !== update.size || hash.digest('hex') !== update.sha256) {
    fs.rmSync(part, { force: true });
    throw new Error('The download does not match the signed release, so it was not installed');
  }
  fs.renameSync(part, file);
  return file;
}

/** Runs the verified installer silently, then quits so it can replace our files. */
export function runInstallerAndQuit(file) {
  if (window.__pdfoolTestInstalled) { window.__pdfoolTestInstalled.push(file); return; } // e2e
  node('child_process').spawn(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => nw.App.quit(), 300);
}
