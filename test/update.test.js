import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { checkForUpdate, verifyManifest, UpdateError, UPDATE_PUBLIC_KEY } from '../src/update.js';
import { download, request } from '../src/updater.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64');
const sign = (text, key = privateKey) => crypto.sign(null, Buffer.from(text), key).toString('base64');
const manifest = (over = {}) => JSON.stringify({
  version: '0.2.0', notes: 'New things',
  windows: { file: 'Smirk-PDF-Setup-0.2.0.exe', sha256: 'a'.repeat(64), size: 1000 }, ...over,
});

test('the app ships a real public key', () => {
  assert.equal(Buffer.from(UPDATE_PUBLIC_KEY, 'base64').length, 32);
});

test('a manifest is trusted only with a valid signature', () => {
  const text = manifest();
  assert.equal(verifyManifest(text, sign(text), crypto, PUB).version, '0.2.0');
  assert.throws(() => verifyManifest(text.replace('0.2.0', '0.2.1'), sign(text), crypto, PUB), UpdateError, 'changed after signing');
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.throws(() => verifyManifest(text, sign(text, other), crypto, PUB), UpdateError, 'signed by someone else');
  assert.throws(() => verifyManifest(text, 'not a signature', crypto, PUB), UpdateError);
});

test('a signed manifest must still name a proper installer', () => {
  for (const windows of [
    { file: 'evil.exe', sha256: 'a'.repeat(64), size: 1 },
    { file: 'Smirk-PDF-Setup-9.9.9.exe', sha256: 'a'.repeat(64), size: 1 }, // not this version's
    { file: 'Smirk-PDF-Setup-0.2.0.exe', sha256: 'xyz', size: 1 },
    { file: 'Smirk-PDF-Setup-0.2.0.exe', sha256: 'a'.repeat(64), size: 0 },
  ]) {
    const text = manifest({ windows });
    assert.throws(() => verifyManifest(text, sign(text), crypto, PUB), UpdateError, JSON.stringify(windows));
  }
});

test('checkForUpdate: newer release found, same or older ignored, none yet is fine', async () => {
  const text = manifest();
  const files = { 'latest.json': text, 'latest.json.sig': sign(text) };
  const get = async (url) => files[url.split('/').pop()] ?? null;
  const u = await checkForUpdate({ currentVersion: '0.1.0', get, crypto, publicKey: PUB });
  assert.equal(u.url, 'https://github.com/PullFool/Smirk-PDF/releases/download/v0.2.0/Smirk-PDF-Setup-0.2.0.exe');
  assert.equal(await checkForUpdate({ currentVersion: '0.2.0', get, crypto, publicKey: PUB }), null);
  assert.equal(await checkForUpdate({ currentVersion: '0.3.0', get, crypto, publicKey: PUB }), null);
  assert.equal(await checkForUpdate({ currentVersion: '0.1.0', get: async () => null, crypto, publicKey: PUB }), null);
});

/** A fake https module serving the given body (after one redirect, as GitHub does). */
const fakeHttps = (body, status = 200) => ({
  get(url, opts, cb) {
    const redirect = url.includes('github.com');
    const res = redirect ? Readable.from([]) : Readable.from([body.subarray(0, 10), body.subarray(10)]);
    res.statusCode = redirect ? 302 : status;
    res.headers = redirect ? { location: 'https://files.example/installer' } : {};
    queueMicrotask(() => cb(res));
    return { setTimeout() {}, on() {} };
  },
});

test('download: kept only when it matches the signed size and SHA-256', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'smirk-upd-'));
  try {
    const body = Buffer.from('installer bytes, pretend this is an exe');
    const update = { file: 'Smirk-PDF-Setup-0.2.0.exe', url: 'https://github.com/x', size: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') };
    const deps = { fs: await import('node:fs'), path, crypto, dir };
    const seen = [];
    const file = await download(update, (p) => seen.push(p), { ...deps, https: fakeHttps(body) });
    assert.deepEqual(readFileSync(file), body);
    assert.equal(seen.at(-1), 1);

    const tampered = Buffer.from(body); tampered[0] ^= 1;
    rmSync(file);
    await assert.rejects(download(update, () => {}, { ...deps, https: fakeHttps(tampered) }), /does not match/);
    assert.ok(!existsSync(file) && !existsSync(`${file}.part`), 'nothing left behind');
    await assert.rejects(download({ ...update, size: 5 }, () => {}, { ...deps, https: fakeHttps(body) }), /larger/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only HTTPS', async () => {
  await assert.rejects(request('http://example.com/x', fakeHttps(Buffer.alloc(0))), /HTTPS/);
});
