// End-to-end UI test: drives the real NW.js app through chromedriver.
// Usage: npm run build && node e2e/run.mjs <scratch-dir>
// Needs Python with pypdf (for the password-protected sample).
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PDFDocument, PDFName } from 'pdf-lib';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeSamples } from './samples.mjs';
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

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
  /** Starts the app (again) on the same profile, like a user opening it. */
  async function startApp() {
    const created = await (await fetch('http://127.0.0.1:9516/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capabilities: { alwaysMatch: { 'goog:chromeOptions': {
        // Keep drawing when other windows cover this one (people use the PC while it runs).
        args: [`nwapp=${APP}`, `--user-data-dir=${PROFILE}`, '--disable-backgrounding-occluded-windows',
          '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
      } } } }),
    })).json();
    sid = created.value?.sessionId;
    assert.ok(sid, `chromedriver session: ${String(created.value?.message).slice(0, 300)}`);
    await wd('POST', '/window/rect', { width: 1200, height: 820 });
  }
  async function restartApp() {
    await wd('DELETE', '');
    await sleep(1500);
    await startApp();
  }
  await startApp();

  step('first run: the tour plays by itself on a sample, every chapter, then the start screen');
  await find(tid('tour'), 20000);
  // As if installed and not yet the default app: asked once, right after the tour.
  await js('window.__pdfoolTestDefault = { registered: true, isDefault: false }; window.__pdfoolOpened = []');
  const seen = [];
  const t0 = Date.now();
  await until('tour finished', async () => {
    const ch = await js('const t = document.querySelector(\'[data-testid="tour"]\'); return t ? t.dataset.chapter : "END"');
    if (ch !== seen.at(-1)) {
      seen.push(ch);
      if (ch === 'highlight' || ch === 'save') await shot(`0-tour-before-${ch}`);
      if (ch === 'image') { await sleep(4500); await shot('0-tour-image'); }
    }
    return ch === 'END';
  }, 240000);
  console.log(`  (${Math.round((Date.now() - t0) / 1000)} s: ${seen.join(' > ')})`);
  assert.deepEqual(seen, ['open', 'pages', 'rotate', 'delete', 'merge', 'split', 'text', 'edittext', 'highlight', 'signature', 'image', 'save', 'END']);
  assert.deepEqual(await js('return window.__pdfoolTourErrors ?? []'), [], 'no chapter failed');

  step('then it offers to become the default PDF app (once), opening Windows\' Default apps page');
  await find(tid('default-dialog'), 10000);
  await shot('0-default-app');
  await click(tid('default-yes'));
  await until('dialog closed', async () => (await count(tid('default-dialog'))) === 0);
  assert.deepEqual(await js('return window.__pdfoolOpened'), ['ms-settings:defaultapps?registeredAppUser=Smirk%20PDF']);
  assert.equal(await js('return localStorage.getItem("pref:defaultAsked")'), 'true');
  await find(tid('welcome'));
  assert.equal(await js('return document.title'), 'Smirk PDF');
  assert.equal(await js('return localStorage.getItem("pdfool.signatures")'), null, 'the demo signature is not kept');
  assert.equal(await js('return localStorage.getItem("pref:tourSeenVersion")'), JSON.stringify(VERSION));

  step('after an update the new chapters play as What\'s new; then nothing on the next start');
  await js('localStorage.setItem("pref:tourSeenVersion", JSON.stringify("0.0.9"))');
  await restartApp();
  await find(tid('tour'), 20000);
  await until('what\'s new heading', () => js(`return document.querySelector(".tour-kicker").textContent === "What's new in Smirk PDF ${VERSION}"`));
  await click(tid('tour-skip'));
  await until('closed', async () => (await count(tid('tour'))) === 0);
  await restartApp();
  await find(tid('welcome'));
  await sleep(1500);
  assert.equal(await count(tid('tour')), 0, 'not shown again');
  assert.equal(await count(tid('default-dialog')), 0, 'default app asked only once');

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
  assert.match(await js('return document.title'), /^sample\.pdf - Smirk PDF$/);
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
  await until('locked.pdf open', async () => /^locked\.pdf - Smirk PDF$/.test(await js('return document.title')));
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
  const [A4W, A4H] = [595.28, 841.89];

  step('edit: open a fresh copy of the sample');
  await open('sample.pdf');
  await until('sample open', async () => /^sample\.pdf - Smirk PDF$/.test(await title()));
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
  assert.match(await title(), /^edited\.pdf - Smirk PDF$/, 'saved: no unsaved mark');
  let out = await saved('edited.pdf');
  assert.deepEqual(sizesOf(out), [PORTRAIT, LANDSCAPE, LANDSCAPE, LANDSCAPE, PORTRAIT, PORTRAIT, PORTRAIT, LANDSCAPE, PORTRAIT]);
  assert.deepEqual(out.getPages().map((p) => p.getRotation().angle), [0, 90, 0, 0, 0, 0, 0, 0, 0]);

  step('Ctrl+S saves further changes to the same file');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[3].click()');
  await click(tid('delete-pages'));
  await waitText(tid('page-count'), /\/ 8/);
  await keys(CTRL, 's');
  await until('saved again', async () => /^edited\.pdf - Smirk PDF$/.test(await title()));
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

  step('a password-protected PDF can be edited and saved, and keeps its password');
  await open('locked.pdf');
  await type(tid('pdf-password'), '1234');
  await click(tid('password-ok'));
  await waitText(tid('page-count'), /\/ 5/);
  await click(tid('rotate-right'));
  await until('edited', async () => /^● locked\.pdf/.test(await title()));
  await dialogs({ saveAs: join(FILES, 'locked-edited.pdf') });
  await keys(CTRL, '\uE008', 's');
  await waitText(tid('notice'), /Saved locked-edited\.pdf/);
  const lockedOut = readFileSync(join(FILES, 'locked-edited.pdf'));
  await assert.rejects(pdfjs.getDocument({ data: new Uint8Array(lockedOut), verbosity: 0 }).promise, { name: 'PasswordException' }, 'still needs the password');
  const unlocked = await pdfjs.getDocument({ data: new Uint8Array(lockedOut), password: '1234', verbosity: 0 }).promise;
  assert.equal(unlocked.numPages, 5);
  assert.equal((await unlocked.getPage(1)).rotate, 90, 'the change is in the saved file');
  await keys(CTRL, 'w');
  await find(tid('welcome'));

  // ---- phase 3: annotations ------------------------------------------------------
  /** Mouse actions in window coordinates: press at the first point, move through the rest, release. */
  async function drag(points, { double = false } = {}) {
    const mv = ([x, y], duration = 0) => ({ type: 'pointerMove', origin: 'viewport', x: Math.round(x), y: Math.round(y), duration });
    const acts = [mv(points[0]), { type: 'pointerDown', button: 0 }];
    for (const pt of points.slice(1)) acts.push(mv(pt, 40));
    acts.push({ type: 'pointerUp', button: 0 });
    if (double) acts.push({ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 });
    await wd('POST', '/actions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: acts }] });
    await wd('DELETE', '/actions');
  }
  const box1 = () => js(`const r = document.querySelector('[data-page="1"]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };`);
  const at = (b, fx, fy) => [b.x + b.w * fx, b.y + b.h * fy];
  const marks = (type) => count(`[data-page="1"] [data-annot="${type}"]`);
  const ENTER = '\uE007';

  step('annotate: open the sample, the annotation tools are shown');
  await open('sample.pdf');
  await until('sample open', async () => /^sample\.pdf - Smirk PDF$/.test(await title()));
  await click(tid('fit-page'));
  await find(tid('annot-bar'));
  await sleep(300);
  let b = await box1();
  const ptPerPx = A4W / b.w;

  step('text: click on the page, type two lines, Ctrl+Enter');
  await click(tid('tool-text'));
  await drag([at(b, 0.1, 0.3)]);
  await type(tid('text-editor'), `Draft\uE008${ENTER}\uE000second line`); // Shift+Enter: new line
  await keys(ENTER); // Enter: done
  await until('text mark', async () => (await marks('text')) === 1);
  assert.equal(await js('return document.querySelectorAll(\'[data-page="1"] [data-annot="text"] text\').length'), 2, 'two lines');
  assert.equal(await count(tid('delete-annot')), 1, 'new text is selected');
  assert.match(await title(), /^● sample\.pdf/);

  step('date: today, already typed');
  await click(tid('tool-date'));
  await drag([at(b, 0.1, 0.45)]);
  const today = await until('date editor', () => js('return document.querySelector(\'[data-testid="text-editor"]\')?.value'));
  assert.match(today, /^\d\d\/\d\d\/\d{4}$/);
  await keys(CTRL, ENTER);
  await until('date mark', async () => (await marks('text')) === 2);

  step('fonts: the list has the installed fonts; Times New Roman bold underlined for the next text');
  await click(tid('tool-text'));
  await until('fonts listed', () => js('return document.querySelectorAll(\'[data-testid="font-family"] option\').length > 20'));
  await js(`const s = document.querySelector('[data-testid="font-family"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'Times New Roman');
    s.dispatchEvent(new Event('change', { bubbles: true }));`);
  await click(tid('font-bold'));
  await click(tid('font-underline'));
  assert.equal(await js('return document.querySelector(\'[data-testid="font-bold"]\').getAttribute("aria-pressed")'), 'true');
  await drag([at(b, 0.55, 0.2)]);
  await type(tid('text-editor'), 'Bold Times');
  await keys(CTRL, ENTER);
  await until('third text', async () => (await marks('text')) === 3);
  const shown = await js('const t = [...document.querySelectorAll(\'[data-page="1"] [data-annot="text"] text\')].find((x) => x.textContent === "Bold Times"); const c = getComputedStyle(t); return [c.fontFamily, c.fontWeight];');
  assert.match(shown[0], /Times New Roman/);
  assert.equal(shown[1], '700');
  assert.equal(await count('[data-page="1"] [data-annot="text"] [data-underline]'), 1, 'underlined');
  // Back to plain Arial for the rest.
  await click(tid('tool-text'));
  await js(`const s = document.querySelector('[data-testid="font-family"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'Arial');
    s.dispatchEvent(new Event('change', { bubbles: true }));`);
  await click(tid('font-underline'));
  assert.equal(await js('return document.querySelector(\'[data-testid="font-underline"]\').getAttribute("aria-pressed")'), 'false');
  await keys('\uE00C');

  step('highlight the title, draw freehand, a box and an arrow');
  await click(tid('tool-highlight'));
  await drag([at(b, 0.08, 0.075), at(b, 0.62, 0.12)]);
  await until('highlight', async () => (await marks('highlight')) === 1);
  await click(tid('tool-ink'));
  await drag([at(b, 0.2, 0.6), at(b, 0.25, 0.55), at(b, 0.3, 0.6), at(b, 0.35, 0.55), at(b, 0.4, 0.6)]);
  await until('ink', async () => (await marks('ink')) === 1);
  await click(tid('tool-rect'));
  await drag([at(b, 0.55, 0.3), at(b, 0.85, 0.4)]);
  await until('box', async () => (await marks('rect')) === 1);
  await click(tid('tool-arrow'));
  await drag([at(b, 0.6, 0.65), at(b, 0.8, 0.55)]);
  await until('arrow', async () => (await marks('arrow')) === 1);
  assert.equal(await count('.tool.active[data-testid="tool-arrow"]'), 1, 'drawing tools stay on');

  step('signature: draw one, then click to place it');
  await click(tid('tool-signature'));
  await find(tid('signature-dialog'));
  const pad = await js(`const r = document.querySelector('[data-testid="sig-pad"]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };`);
  await drag([at(pad, 0.1, 0.7), at(pad, 0.2, 0.3), at(pad, 0.3, 0.7), at(pad, 0.45, 0.4), at(pad, 0.6, 0.6), at(pad, 0.8, 0.35)]);
  await shot('11-signature-pad');
  await click(tid('sig-ok'));
  await until('dialog closed', async () => (await count(tid('signature-dialog'))) === 0);
  await drag([at(b, 0.7, 0.8)]);
  await until('signature', async () => (await marks('image')) === 1);
  assert.equal(await count('.tool.active[data-testid="tool-select"]'), 1, 'back to selecting after placing');
  await shot('12-annotated');

  step('signature from a picture: the white paper is made see-through');
  execFileSync('python', ['-c', `from PIL import Image, ImageDraw
im = Image.new('RGB', (300, 120), (250, 250, 247)); d = ImageDraw.Draw(im)
d.line([(20, 90), (80, 20), (140, 90), (200, 30), (280, 80)], fill=(20, 30, 110), width=6)
im.save(r'${join(FILES, 'sig.jpg')}', quality=90)`]);
  await click(tid('tool-signature'));
  await find(tid('signature-dialog'));
  await click(tid('sig-tab-image'));
  await type(tid('sig-file'), join(FILES, 'sig.jpg'));
  await find(tid('sig-preview'));
  const corner = await js(`const img = document.querySelector('[data-testid="sig-preview"]');
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, 1, 1).data[3];`);
  assert.equal(corner, 0, 'background removed');
  await click(tid('sig-ok'));
  await drag([at(b, 0.3, 0.88)]);
  await until('second signature', async () => (await marks('image')) === 2);
  await keys(CTRL, 'z');
  await until('undone', async () => (await marks('image')) === 1);

  step('move the text by dragging it; undo puts it back, redo moves it again');
  const textPos = () => js('return document.querySelector(\'[data-page="1"] [data-annot="text"]\').getAttribute("transform")');
  const before = await textPos();
  const grab = at(b, 0.1, 0.3).map((n) => n + 6);
  await drag([grab, [grab[0] + 30, grab[1]], [grab[0] + 60, grab[1]]]);
  await until('moved', async () => (await textPos()) !== before);
  const moved = await textPos();
  await keys(CTRL, 'z');
  await until('back', async () => (await textPos()) === before);
  await keys(CTRL, 'y');
  await until('moved again', async () => (await textPos()) === moved);

  step('click the box and press Delete: only the box goes, not the page');
  await drag([at(b, 0.55, 0.35)]);
  await find(tid('delete-annot'));
  await keys('\uE017');
  await until('box gone', async () => (await marks('rect')) === 0);
  await waitText(tid('page-count'), /\/ 5/);

  step('double-click the text to change it (₱ and ñ too)');
  await drag([[grab[0] + 60, grab[1]]], { double: true });
  await find(tid('text-editor'));
  await type(tid('text-editor'), `${CTRL}a${NULL}Approved ₱500\uE008${ENTER}\uE000Niño`);
  await keys(CTRL, ENTER);
  await until('edited', () => js('return document.querySelector(\'[data-page="1"] [data-annot="text"]\').textContent === "Approved ₱500Niño"'));

  step('Esc goes back to selecting');
  await click(tid('tool-ink'));
  await keys('\uE00C');
  assert.equal(await count('.tool.active[data-testid="tool-select"]'), 1);

  step('edit text: click a line, see the warning, change it; the old words are covered (and removed on save)');
  await click(tid('tool-edittext'));
  await drag([at(b, 0.2, 0.15), at(b, 0.21, 0.16)]); // pass over the line first: it is outlined
  await find(tid('edit-hover'));
  await drag([at(b, 0.15, 0.165)]);
  const oldLine = await until('editor', () => js('return document.querySelector(\'[data-testid="text-editor"]\')?.value'));
  assert.equal(oldLine, 'This sample has five pages.');
  assert.match(await js('return document.querySelector(\'[data-testid="edit-warning"]\')?.textContent'), /may not match the original/);
  await shot('12a-edit-warning');
  await type(tid('text-editor'), `${CTRL}a${NULL}This sample has six pages.`);
  await keys(CTRL, ENTER);
  await until('replaced', () => js(`return [...document.querySelectorAll('[data-page="1"] [data-annot="text"]')]
    .some((g) => g.textContent === 'This sample has six pages.' && g.querySelector('[data-cover]'))`));
  assert.equal(await js('return document.querySelector(\'[data-page="1"] [data-cover]\').getAttribute("fill")'), '#ffffff', 'paper colour');
  const inkColor = await js(`return [...document.querySelectorAll('[data-page="1"] [data-annot="text"]')]
    .find((g) => g.querySelector('[data-cover]')).querySelector('text').getAttribute('fill')`);
  assert.ok(parseInt(inkColor.slice(1, 3), 16) < 60, `dark text like the page's (${inkColor})`);
  await shot('12b-edit-text');

  step('picture: pick a JPEG, click to place it');
  await type(tid('image-input'), join(FILES, 'sig.jpg'));
  await until('image tool on', async () => (await count('.tool.active[data-testid="tool-image"]')) === 1);
  await drag([at(b, 0.3, 0.75)]);
  await until('picture placed', async () => (await marks('image')) === 2);

  step('print includes the marks');
  await js('window.__printed = null; window.print = () => { window.__printed = document.querySelectorAll("#print-root img").length; }');
  await click(tid('print'));
  await until('printed', () => js('return window.__printed'), 30000);
  assert.equal(await js('return window.__printed'), 5);

  step('Save As: the marks are drawn into the page where they were placed');
  await dialogs({ saveAs: join(FILES, 'annotated.pdf') });
  await keys(CTRL, '\uE008', 's');
  await waitText(tid('notice'), /Saved annotated\.pdf/);
  assert.match(await title(), /^annotated\.pdf - Smirk PDF$/);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(join(FILES, 'annotated.pdf'))), useSystemFonts: false, standardFontDataUrl: join(APP, 'node_modules/pdfjs-dist/standard_fonts/').replace(/\\/g, '/') }).promise;
  const p1 = await doc.getPage(1);
  const items = (await p1.getTextContent()).items;
  const strs = items.map((i) => i.str);
  assert.ok(strs.includes('Approved ₱500'), `text saved: ${JSON.stringify(strs)}`);
  assert.ok(strs.includes('Niño'));
  assert.ok(strs.includes(today), 'date saved');
  const first = items.find((i) => i.str === 'Approved ₱500');
  const expectX = (0.1 * b.w + 60) * ptPerPx;
  const expectY = A4H - 0.3 * b.h * ptPerPx - 12 * 0.9;
  assert.ok(Math.abs(first.transform[4] - expectX) < 4, `x ${first.transform[4]} ≈ ${expectX}`);
  assert.ok(Math.abs(first.transform[5] - expectY) < 4, `y ${first.transform[5]} ≈ ${expectY}`);
  const ops = (await p1.getOperatorList()).fnArray;
  assert.ok(ops.includes(pdfjs.OPS.paintImageXObject), 'signature image drawn');
  assert.equal(await count('[data-page="1"] [data-annot]'), 9, 'marks still editable while the file is open');
  assert.ok(strs.includes('This sample has six pages.'), 'edited line saved');
  assert.ok(!strs.some((s) => /five pages/.test(s)), `old words taken out of the file: ${JSON.stringify(strs)}`);
  assert.ok(readFileSync(join(FILES, 'annotated.pdf')).includes('/DCTDecode'), 'the photo stays JPEG');
  assert.ok(strs.includes('Bold Times'));
  const saved1 = (await saved('annotated.pdf')).getPage(0).node.Resources().lookup(PDFName.of('Font'));
  const baseFonts = saved1.keys().map((k) => saved1.lookup(k).lookup(PDFName.of('BaseFont')).toString());
  assert.ok(baseFonts.some((n) => /TimesNewRoman.*Bold/.test(n)), `Times bold embedded: ${baseFonts}`);
  assert.ok(baseFonts.some((n) => /Arial/.test(n)), `Arial for the rest: ${baseFonts}`);
  await doc.destroy();

  step('follows Windows\' light / dark setting');
  const scheme = (value) => wd('POST', '/goog/cdp/execute', { cmd: 'Emulation.setEmulatedMedia', params: { features: [{ name: 'prefers-color-scheme', value }] } });
  const bodyBg = () => js('return getComputedStyle(document.body).backgroundColor');
  const systemBg = await bodyBg(); // whatever this PC is set to
  await scheme('dark');
  await until('dark theme', async () => (await bodyBg()) === 'rgb(27, 29, 33)');
  await scheme('light');
  await until('light theme', async () => (await bodyBg()) === 'rgb(243, 244, 246)');
  await shot('13-light-theme');
  await click(tid('tool-edittext'));
  await drag([at(b, 0.15, 0.165)]);
  await find(tid('edit-warning'));
  await shot('13b-light-edit');
  await keys('\uE00C');
  await keys('\uE00C');
  await scheme('');
  await until('back to the PC\'s setting', async () => (await bodyBg()) === systemBg);

  step('rotating a page with marks turns them with it');
  await js('document.querySelectorAll(\'[data-testid="thumb"]\')[0].click()');
  await click(tid('rotate-right'));
  await until('page 1 wide', async () => (await pageShape(1)) === 'wide');
  await sleep(400);
  await shot('13-rotated-annotated');

  step('Save a copy as: writes the changes to another file, keeps working on this one');
  await until('dirty', async () => /^● annotated\.pdf - Smirk PDF$/.test(await title()));
  await dialogs({ saveAs: join(FILES, 'annotated-copy.pdf') });
  await click(tid('save-copy'));
  await waitText(tid('notice'), /Saved a copy as annotated-copy\.pdf\. You are still working on annotated\.pdf/);
  assert.match(await title(), /^● annotated\.pdf - Smirk PDF$/, 'same file, still unsaved');
  assert.equal((await saved('annotated-copy.pdf')).getPage(0).getRotation().angle, 90, 'the copy has the change');
  assert.equal((await saved('annotated.pdf')).getPage(0).getRotation().angle, 0, 'the original file is untouched');
  await keys(CTRL, 'z');

  step('? replays the tour; Esc ends it and the open document comes back with its changes');
  await open('sample.pdf');
  await until('sample open', async () => /^sample\.pdf - Smirk PDF$/.test(await title()));
  await click(tid('rotate-right'));
  await until('dirty', async () => /^● sample\.pdf/.test(await title()));
  await click(tid('help'));
  await until('tour sample open', async () => /Tour sample\.pdf/.test(await title()));
  await until('second chapter', () => js('return document.querySelector(\'[data-testid="tour"]\')?.dataset.chapter === "pages"'), 30000);
  await keys('\uE00C'); // Esc
  await until('tour gone', async () => (await count(tid('tour'))) === 0);
  await until('document back', async () => /^● sample\.pdf - Smirk PDF$/.test(await title()));
  await waitText(tid('page-count'), /\/ 5/);
  assert.equal(await pageShape(1), 'wide', 'the rotation is still there');
  await keys(CTRL, 'z');
  await until('undo still works', async () => /^sample\.pdf - Smirk PDF$/.test(await title()));

  step('update: a newer signed release shows a card; Install offers to save first, then installs');
  const fakeUpdate = `window.__pdfoolTestUpdate = { version: '9.9.0', notes: 'Smirk PDF v9.9.0', file: 'Smirk-PDF-Setup-9.9.0.exe' };
    window.__pdfoolTestDownload = 'C:/Temp/Smirk-PDF-Setup-9.9.0.exe'; window.__pdfoolTestInstalled = [];`;
  await restartApp();
  await js(fakeUpdate);
  await find(tid('update-card'), 10000);
  await click(tid('update-later'));
  await until('card gone', async () => (await count(tid('update-card'))) === 0);
  await restartApp();
  await js(fakeUpdate);
  await open('sample.pdf');
  await until('sample open', async () => /^sample\.pdf - Smirk PDF$/.test(await title()));
  await click(tid('rotate-right'));
  await find(tid('update-card'), 10000);
  await shot('14-update-card');
  await click(tid('update-install'));
  await find(tid('unsaved-dialog'));
  assert.deepEqual(await js('return window.__pdfoolTestInstalled'), [], 'nothing installed before the user answers');
  await click(tid('unsaved-discard'));
  await until('installer started', async () => (await js('return window.__pdfoolTestInstalled.length')) === 1);
  assert.deepEqual(await js('return window.__pdfoolTestInstalled'), ['C:/Temp/Smirk-PDF-Setup-9.9.0.exe']);

  console.log('\nE2E PASSED');
} catch (e) {
  console.error('\nE2E FAILED:', e.message);
  try { await shot('x-failure'); } catch { /* no session */ }
  process.exitCode = 1;
} finally {
  try { await wd('DELETE', ''); } catch { /* already gone */ }
  driver.kill();
}
