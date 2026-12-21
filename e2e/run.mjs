// End-to-end UI test: drives the real NW.js app through chromedriver.
// Usage: npm run build && node e2e/run.mjs <scratch-dir>
// Needs Python with pypdf (for the password-protected sample).
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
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

  // ---- phase 2: page tools, saving ----------------------------------------------
  const thumbs = () => wd('POST', '/elements', { using: 'css selector', value: tid('thumb') }).then((l) => l.map((x) => Object.values(x)[0]));
  const ctrlClickThumb = (i) => js(`document.querySelectorAll('[data-testid="thumb"]')[${i}]
    .dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`);
  const pageShape = (n) => js(`const r = document.querySelector('[data-page="${n}"]').getBoundingClientRect(); return r.width > r.height ? 'wide' : 'tall';`);
  const title = () => js('return document.title');
  const saved = (name) => PDFDocument.load(readFileSync(join(FILES, name)));
  const sizesOf = (doc) => doc.getPages().map((p) => {
    const { width, height } = p.getSize();
    const turned = p.getRotation().angle % 180 !== 0;
    return `${Math.round(turned ? height : width)}x${Math.round(turned ? width : height)}`;
  });
  const dialogs = (answers) => js('window.__pdfoolTestDialogs = arguments[0]', answers);
  const PORTRAIT = '595x842', LANDSCAPE = '842x595';

  step('edit: open a fresh copy of the sample');
  await open('sample.pdf');
  await until('sample open', async () => /^sample\.pdf - PDFool$/.test(await title()));
  await click(tid('fit-page'));

  step('rotate page 1: it turns wide, the title shows unsaved changes; undo and redo');
  await click(tid('rotate-right'));
  await until('page 1 wide', async () => (await pageShape(1)) === 'wide');
  assert.match(await title(), /^● sample\.pdf/);
  await click(tid('undo'));
  await until('page 1 tall again', async () => (await pageShape(1)) === 'tall');
  assert.match(await title(), /^sample\.pdf/, 'back to unchanged');
  await keys(CTRL, 'y');
  await until('page 1 wide again', async () => (await pageShape(1)) === 'wide');
  await until('thumbnail turned too', () => js(`const c = document.querySelector('[data-testid="thumb"] canvas'); return c && c.width > c.height;`));
  await shot('8-rotated');

  step('select pages 2 and 3 with Ctrl+click and delete them with the Delete key');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[1].click()');
  await ctrlClickThumb(2);
  await until('2 selected', async () => (await count('[data-selected]')) === 2);
  await keys('\uE017'); // Delete
  await waitText(tid('page-count'), /\/ 3/);

  step('drag the last page to the front');
  await js(`const t = document.querySelectorAll('[data-testid="thumb"]');
    const dt = new DataTransfer();
    const fire = (el, type, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
    const top = t[0].getBoundingClientRect().top + 5;
    fire(t[2], 'dragstart', 0); fire(t[0], 'dragover', top); fire(t[0], 'drop', top); fire(t[2], 'dragend', 0);`);
  await until('last page first', () => js('return document.querySelector(\'[data-page="1"] .textLayer\')?.textContent.includes("Last page")'));

  step('insert a blank page after page 3, then all of sample.pdf after it');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[2].click()');
  await click(tid('insert-blank'));
  await waitText(tid('page-count'), /\/ 4/);
  await type(tid('insert-input'), join(FILES, 'sample.pdf'));
  await waitText(tid('page-count'), /\/ 9/);
  await waitText(tid('notice'), /Inserted 5 pages from sample\.pdf/);
  assert.equal((await thumbs()).length, 9);
  await shot('9-edited');

  step('Save As writes exactly what is on screen');
  await dialogs({ saveAs: join(FILES, 'edited.pdf') });
  await keys(CTRL, '\uE008', 's'); // Ctrl+Shift+S
  await waitText(tid('notice'), /Saved edited\.pdf/);
  assert.match(await title(), /^edited\.pdf - PDFool$/, 'saved: no unsaved mark');
  let out = await saved('edited.pdf');
  assert.deepEqual(sizesOf(out), [PORTRAIT, LANDSCAPE, LANDSCAPE, LANDSCAPE, PORTRAIT, PORTRAIT, PORTRAIT, LANDSCAPE, PORTRAIT]);
  assert.deepEqual(out.getPages().map((p) => p.getRotation().angle), [0, 90, 0, 0, 0, 0, 0, 0, 0]);

  step('Ctrl+S saves further changes to the same file');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[3].click()');
  await click(tid('delete-pages'));
  await waitText(tid('page-count'), /\/ 8/);
  await keys(CTRL, 's');
  await until('saved again', async () => /^edited\.pdf - PDFool$/.test(await title()));
  out = await saved('edited.pdf');
  assert.equal(out.getPageCount(), 8, 'blank page gone from the file');

  step('extract pages 2-3 to a new PDF');
  await dialogs({ saveAs: join(FILES, 'extract.pdf') });
  await click(tid('extract'));
  await find(tid('extract-dialog'));
  await type(tid('extract-range'), `${CTRL}a${NULL}9`);
  await click(tid('extract-ok'));
  await waitText(tid('extract-error'), /from 1 to 8/);
  await type(tid('extract-range'), `${CTRL}a${NULL}2-3`);
  await click(tid('extract-ok'));
  await waitText(tid('notice'), /Saved 2 pages to extract\.pdf/);
  out = await saved('extract.pdf');
  assert.deepEqual(sizesOf(out), [LANDSCAPE, LANDSCAPE]);
  assert.deepEqual(out.getPages().map((p) => p.getRotation().angle), [90, 0]);

  step('split pages 1-2 into one file each');
  const splitDir = join(FILES, 'split');
  mkdirSync(splitDir, { recursive: true });
  await dialogs({ folder: splitDir });
  await click(tid('extract'));
  await type(tid('extract-range'), `${CTRL}a${NULL}1-2`);
  await click(tid('extract-each'));
  await click(tid('extract-ok'));
  await waitText(tid('notice'), /Saved 2 PDF files/);
  assert.deepEqual(readdirSync(splitDir).sort(), ['edited - page 1.pdf', 'edited - page 2.pdf']);
  assert.equal((await PDFDocument.load(readFileSync(join(splitDir, 'edited - page 2.pdf')))).getPageCount(), 1);

  step('closing with unsaved changes asks first');
  await click(tid('rotate-left'));
  await keys(CTRL, 'w');
  await find(tid('unsaved-dialog'));
  await shot('10-unsaved');
  await click(tid('unsaved-cancel'));
  assert.equal(await count(tid('welcome')), 0, 'cancel keeps the document open');
  await keys(CTRL, 'w');
  await click(tid('unsaved-discard'));
  await find(tid('welcome'));
  assert.equal((await saved('edited.pdf')).getPageCount(), 8, 'discarded changes not written');

  step('a password-protected PDF can be read but not edited');
  await open('locked.pdf');
  await type(tid('pdf-password'), '1234');
  await click(tid('password-ok'));
  await waitText(tid('page-count'), /\/ 5/);
  await click(tid('rotate-right'));
  await waitText(tid('error'), /password-protected/);
  assert.match(await title(), /^locked\.pdf/, 'no change made');

  console.log('\nE2E PASSED');
} catch (e) {
  console.error('\nE2E FAILED:', e.message);
  try { await shot('x-failure'); } catch { /* no session */ }
  process.exitCode = 1;
} finally {
  try { await wd('DELETE', ''); } catch { /* already gone */ }
  driver.kill();
}
