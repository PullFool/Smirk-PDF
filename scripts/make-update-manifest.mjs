// Writes latest.json and latest.json.sig for a release (run by .github/workflows/release.yml).
//   UPDATE_SIGNING_KEY=<base64 PKCS#8 Ed25519 private key> \
//   node scripts/make-update-manifest.mjs <version> <Smirk-PDF-Setup-x.y.z.exe> <out-dir>
// The app refuses any manifest that does not verify against UPDATE_PUBLIC_KEY (src/update.js).
import crypto from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { UPDATE_PUBLIC_KEY, verifyManifest } from '../src/update.js';

const [version, exe, outDir] = process.argv.slice(2);
const secret = process.env.UPDATE_SIGNING_KEY?.trim();
if (!outDir || !secret) {
  console.error('usage: UPDATE_SIGNING_KEY=... node scripts/make-update-manifest.mjs <version> <installer.exe> <out-dir>');
  process.exit(2);
}
let key;
try {
  key = crypto.createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' });
} catch {
  console.error('UPDATE_SIGNING_KEY is not a valid key');
  process.exit(1);
}
const pub = Buffer.from(crypto.createPublicKey(key).export({ format: 'jwk' }).x, 'base64url').toString('base64');
if (pub !== UPDATE_PUBLIC_KEY) {
  console.error('UPDATE_SIGNING_KEY does not match UPDATE_PUBLIC_KEY in src/update.js');
  process.exit(1);
}
const manifest = {
  version,
  publishedAt: new Date().toISOString(),
  notes: process.env.RELEASE_NOTES ?? '',
  windows: {
    file: basename(exe),
    sha256: crypto.createHash('sha256').update(readFileSync(exe)).digest('hex'),
    size: statSync(exe).size,
  },
};
const text = `${JSON.stringify(manifest, null, 2)}\n`;
const sig = crypto.sign(null, Buffer.from(text), key).toString('base64');
verifyManifest(text, sig, crypto); // fail the release now rather than in every app
writeFileSync(join(outDir, 'latest.json'), text);
writeFileSync(join(outDir, 'latest.json.sig'), `${sig}\n`);
console.log(text);
