// End-to-end UI test: drives the real NW.js app through chromedriver.
// Usage: npm run build && node e2e/run.mjs <scratch-dir>
// Needs Python with pypdf (for the password-protected sample).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeSamples } from './samples.mjs';

const [SCRATCH] = process.argv.slice(2);
if (!SCRATCH) { console.error('usage: node e2e/run.mjs <scratch-dir>'); process.exit(2); }
const APP = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NW_DIR = join(APP, 'node_modules/nw/nwjs-sdk-v0.92.0-win-x64');
const PROFILE = join(SCRATCH, 'nw-profile');
const SHOTS = join(SCRATCH, 'shots');
const FILES = join(SCRATCH, 'files');
rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });
mkdirSync(FILES, { recursive: true });

const CTRL = '\uE009';
const NULL = '\uE000';
const driver = spawn(join(NW_DIR, 'chromedriver.exe'), ['--port=9516'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sid;

async function wd(method, path, body) {
  const res = await fetch(`http://127.0.0.1:9516/session/${sid}${path}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (data.value?.error) throw new Error(`${path}: ${data.value.error} ${data.value.message?.split('\n')[0]}`);
  return data.value;
}
async function find(css, timeout = 10000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { return Object.values(await wd('POST', '/element', { using: 'css selector', value: css }))[0]; } catch {
      if (Date.now() > end) throw new Error(`not found: ${css}`);
      await sleep(150);
    }
  }
}
const tid = (id) => `[data-testid="${id}"]`;
const click = async (css) => wd('POST', `/element/${await find(css)}/click`, {});
const type = async (css, text) => wd('POST', `/element/${await find(css)}/value`, { text });
/** Presses keys like a real keyboard (to whatever has focus): keys(CTRL, 'f') = Ctrl+F. */
async function keys(...ks) {
  const down = ks.map((value) => ({ type: 'keyDown', value }));
  const up = [...ks].reverse().map((value) => ({ type: 'keyUp', value }));
  await wd('POST', '/actions', { actions: [{ type: 'key', id: 'kb', actions: [...down, ...up] }] });
  await wd('DELETE', '/actions');
}
const text = async (css) => wd('GET', `/element/${await find(css)}/text`);
const count = async (css) => (await wd('POST', '/elements', { using: 'css selector', value: css })).length;
const js = (script, ...args) => wd('POST', '/execute/sync', { script, args });
async function until(what, fn, timeout = 15000) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
    if (Date.now() > end) throw new Error(`timed out: ${what} (last: ${JSON.stringify(last)})`);
    await sleep(200);
  }
}
const waitText = (css, re, timeout) => until(`${css} ~ ${re}`, async () => { const t = await text(css); return re.test(t) && t; }, timeout);
async function shot(name) {
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(await wd('GET', '/screenshot'), 'base64'));
}
const step = (s) => console.log(`• ${s}`);
const open = (file) => type(tid('file-input'), join(FILES, file));
const pageInView = () => js('return document.querySelector(\'[data-testid="page-input"]\').value');

try {
  await makeSamples(FILES);
  await sleep(800);
  const created = await (await fetch('http://127.0.0.1:9516/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ capabilities: { alwaysMatch: { 'goog:chromeOptions': {
      args: [`nwapp=${APP}`, `--user-data-dir=${PROFILE}`],
    } } } }),
  })).json();
  sid = created.value?.sessionId;
  assert.ok(sid, `chromedriver session: ${String(created.value?.message).slice(0, 300)}`);
  await wd('POST', '/window/rect', { width: 1200, height: 820 });

  step('starts on the welcome screen');
  await find(tid('welcome'));
  await shot('1-welcome');

  step('a file that is not a PDF shows an error, not a crash');
  await open('broken.pdf');
  await waitText(tid('error'), /Could not open .broken\.pdf/);
  assert.ok(await count(tid('welcome')), 'still on welcome');

  step('opens a PDF: pages, thumbnails, title');
  await open('sample.pdf');
  await waitText(tid('page-count'), /\/ 5/);
  assert.equal(await count(tid('thumb')), 5);
  assert.equal(await count(tid('error')), 0, 'old error cleared');
  await until('first page drawn', () => js('return !!document.querySelector(\'[data-page="1"] canvas\')'));
  assert.match(await js('return document.title'), /^sample\.pdf - PDFool$/);
  await sleep(500);
  await shot('2-open');

  step('text layer: page text is there to select and copy');
  await until('text layer', () => js('return document.querySelector(\'[data-page="1"] .textLayer\').textContent.includes("Annual Report 2026")'));

  step('fit width: the page fills the viewer');
  const fitW = await js(`const v = document.querySelector('[data-testid="viewer"]'); const p = document.querySelector('[data-page="1"]');
    return [v.clientWidth, p.getBoundingClientRect().width];`);
  assert.ok(Math.abs(fitW[0] - 24 - fitW[1]) < 2, `page ${fitW[1]} vs viewer ${fitW[0]}`);
  const gaps = await js(`const v = document.querySelector('[data-testid="viewer"]').getBoundingClientRect();
    const p = document.querySelector('[data-page="1"]').getBoundingClientRect(); return [p.left - v.left, v.right - p.right];`);
  assert.ok(gaps[0] > 0 && gaps[1] > 0 && Math.abs(gaps[0] - gaps[1]) < 24, `page centred, fully visible: ${gaps}`);

  step('zoom in and out, fit page');
  const z0 = await text(tid('zoom-label'));
  await click(tid('zoom-in'));
  await until('zoom changed', async () => (await text(tid('zoom-label'))) !== z0);
  await click(tid('zoom-out')); await click(tid('zoom-out'));
  await click(tid('fit-page'));
  await sleep(300);
  const fitP = await js(`const v = document.querySelector('[data-testid="viewer"]'); const p = document.querySelector('[data-page="1"]');
    return [v.clientHeight, p.getBoundingClientRect().height];`);
  assert.ok(fitP[1] <= fitP[0] - 20, `whole page visible: page ${fitP[1]} in ${fitP[0]}`);
  await shot('3-fit-page');
  await click(tid('fit-width'));

  step('go to page 4 by number; the landscape page is wider than tall');
  await type(tid('page-input'), `${CTRL}a${NULL}4\n`);
  await until('page 4 in view', async () => (await pageInView()) === '4');
  const p4 = await js('const r = document.querySelector(\'[data-page="4"]\').getBoundingClientRect(); return [r.width, r.height, r.top];');
  assert.ok(p4[0] > p4[1], 'landscape');
  assert.ok(p4[2] < 200, `page 4 at the top (${p4[2]})`);
  await until('page 4 drawn', () => js('return !!document.querySelector(\'[data-page="4"] canvas\')'));
  await shot('4-page4');

  step('thumbnail click jumps to that page');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[1].click()');
  await until('page 2', async () => (await pageInView()) === '2');

  step('Home and End');
  await keys('\uE010'); // End
  await until('last page', async () => (await pageInView()) === '5');
  await keys('\uE011'); // Home
  await until('first page', async () => (await pageInView()) === '1');

  step('find: Ctrl+F, case-insensitive hits, next/previous');
  await keys(CTRL, 'f');
  await find(tid('searchbar'));
  await type(tid('search-input'), 'budget');
  await waitText(tid('search-status'), /^1 of 3$/);
  await until('hit on page 2 highlighted', () => js('return !!document.querySelector(\'[data-page="2"] .hit.active\')'));
  await until('page 2 in view', async () => (await pageInView()) === '2');
  await shot('5-find');
  await type(tid('search-input'), '\n');
  await waitText(tid('search-status'), /^2 of 3$/);
  await until('active hit on page 3', () => js('return !!document.querySelector(\'[data-page="3"] .hit.active\')'));
  await type(tid('search-input'), '\uE008\n\uE000'); // Shift+Enter
  await waitText(tid('search-status'), /^1 of 3$/);

  step('find: a phrase that wraps onto the next line');
  await type(tid('search-input'), `${CTRL}a${NULL}annual report`);
  await waitText(tid('search-status'), /^2 of 2$|^1 of 2$/);
  await type(tid('search-input'), '\n');
  await until('wrapped hit on page 3', () => js('return document.querySelectorAll(\'[data-page="3"] .hit.active\').length === 2'));

  step('find: no results, then Esc closes and clears the highlights');
  await type(tid('search-input'), `${CTRL}a${NULL}zebra`);
  await waitText(tid('search-status'), /No results/);
  await type(tid('search-input'), '\uE00C'); // Esc
  await until('search closed', async () => (await count(tid('searchbar'))) === 0);
  assert.equal(await js('return document.querySelectorAll(".hit").length'), 0);

  step('print renders every page, then opens the print dialog');
  await js('window.__printed = null; window.print = () => { window.__printed = document.querySelectorAll("#print-root img").length; }');
  await click(tid('print'));
  await until('printed', () => js('return window.__printed'), 30000);
  assert.equal(await js('return window.__printed'), 5);
  assert.equal(await js('return document.querySelectorAll("#print-root img").length'), 0, 'print images cleaned up');

  step('Ctrl+W closes; the file is in Recent and opens again from there');
  await keys(CTRL, 'w');
  await find(tid('welcome'));
  assert.match(await text(tid('recent-item')), /sample\.pdf/);
  await shot('6-recent');
  await click(tid('recent-item'));
  await waitText(tid('page-count'), /\/ 5/);

  step('password-protected PDF: wrong password, then the right one');
  await open('locked.pdf');
  await find(tid('password-dialog'));
  await type(tid('pdf-password'), 'nope');
  await click(tid('password-ok'));
  await find(tid('password-error'));
  await shot('7-password');
  await type(tid('pdf-password'), '1234');
  await click(tid('password-ok'));
  await until('locked.pdf open', async () => /^locked\.pdf - PDFool$/.test(await js('return document.title')));
  await waitText(tid('page-count'), /\/ 5/);

  step('sidebar toggles with F4');
  await keys('\uE034'); // F4
  await until('sidebar hidden', async () => (await count(tid('sidebar'))) === 0);
  await keys('\uE034');
  await find(tid('sidebar'));

  console.log('\nE2E PASSED');
} catch (e) {
  console.error('\nE2E FAILED:', e.message);
  try { await shot('x-failure'); } catch { /* no session */ }
  process.exitCode = 1;
} finally {
  try { await wd('DELETE', ''); } catch { /* already gone */ }
  driver.kill();
}
