// App updates. Every release on GitHub carries, next to its installer:
//   latest.json      { version, notes, publishedAt, windows: { file, sha256, size } }
//   latest.json.sig  base64 Ed25519 signature of the exact bytes of latest.json
//
// The signing key lives only in the release workflow's secrets. The app trusts a manifest
// only if it verifies against UPDATE_PUBLIC_KEY, then checks the download against the
// manifest's SHA-256: someone who gets into the GitHub account or the download host still
// cannot make the app install their own build.
//
// Pure functions; Node's crypto module is passed in (the app gets it from NW.js).
import { compareVersions } from './tour/schedule.js';

export const UPDATE_PUBLIC_KEY = 'bD58G/Dy6vvmtWs4Ww20OM4usxEd28slHmqjBSuYhL8=';
export const RELEASES = 'https://github.com/PullFool/Smirk-PDF/releases';

const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const FILE_RE = /^Smirk-PDF-Setup-\d+\.\d+\.\d+\.exe$/;
const SHA_RE = /^[0-9a-f]{64}$/;
const MAX_FILE_BYTES = 1024 * 1024 * 1024;

export class UpdateError extends Error {}

const fromB64 = (b64) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
const b64url = (b64) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Parses latest.json only if its signature is valid; throws UpdateError otherwise. */
export function verifyManifest(text, signatureB64, crypto, publicKeyB64 = UPDATE_PUBLIC_KEY) {
  let ok = false;
  try {
    const key = crypto.createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: b64url(publicKeyB64) },
      format: 'jwk',
    });
    ok = crypto.verify(null, new TextEncoder().encode(text), key, fromB64(String(signatureB64).trim()));
  } catch { /* malformed signature or key: not ok */ }
  if (!ok) throw new UpdateError('Update signature is not valid');

  let m;
  try { m = JSON.parse(text); } catch { throw new UpdateError('Update manifest is not JSON'); }
  if (!m || typeof m !== 'object' || !VERSION_RE.test(m.version ?? '')) throw new UpdateError('Update manifest has no version');
  const f = m.windows;
  if (!f || !FILE_RE.test(f.file ?? '') || !f.file.includes(`-${m.version}.exe`) || !SHA_RE.test(f.sha256 ?? '')
    || !Number.isInteger(f.size) || f.size <= 0 || f.size > MAX_FILE_BYTES) {
    throw new UpdateError('Update manifest has a bad Windows entry');
  }
  return m;
}

/**
 * Asks GitHub whether a newer signed release exists. Resolves null when there is none,
 * otherwise { version, notes, file, sha256, size, url }.
 * @param get (url) -> Promise<string|null>  (null when not found)
 */
export async function checkForUpdate({ currentVersion, get, crypto, publicKey = UPDATE_PUBLIC_KEY, releases = RELEASES }) {
  const base = `${releases}/latest/download/`;
  const [text, sig] = await Promise.all([get(`${base}latest.json`), get(`${base}latest.json.sig`)]);
  if (text == null || sig == null) return null;
  const m = verifyManifest(text, sig, crypto, publicKey);
  if (compareVersions(m.version, currentVersion) <= 0) return null;
  return {
    version: m.version,
    notes: typeof m.notes === 'string' ? m.notes.slice(0, 500) : '',
    file: m.windows.file,
    sha256: m.windows.sha256,
    size: m.windows.size,
    url: `${releases}/download/v${m.version}/${m.windows.file}`,
  };
}
