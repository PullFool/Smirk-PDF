// The tour, one chapter per feature. Each chapter works on the sample document by itself
// (so "What's new" can play just some of them), and `since` is the app version that
// brought the feature: after an update, chapters newer than the last version the user
// saw are played as "What's new". Add a chapter here with each new feature.

const tid = (id) => `[data-testid="${id}"]`;
const page = (n) => `[data-page="${n}"]`;
const layer = (n) => `${page(n)} ${tid('annot-layer')}`;
const thumb = (i) => () => document.querySelectorAll(tid('thumb'))[i];
const lastThumb = () => { const t = document.querySelectorAll(tid('thumb')); return t[t.length - 1]; };

/** Shows page n (1-based) at the top of the view and waits until it is drawn. */
async function showPage(d, api, n) {
  api.goTo(n - 1);
  await d.el(`${page(n)}[data-rendered]`);
  await d.wait(300);
}

async function annotTools(d, api) {
  api.showAnnotBar();
  await d.el(tid('annot-bar'));
}

/** Finishes typing in the text box (what Ctrl+Enter does). */
async function finishText(d) {
  const ed = await d.el(tid('text-editor'));
  await d.wait(500);
  d.key(ed, 'Enter', { ctrlKey: true });
  await d.until(() => !d.$(tid('text-editor')), 'text to be placed');
}

export const CHAPTERS = [
  {
    id: 'open', since: '0.1.0',
    title: 'Open a PDF',
    text: 'Click Open, drop a PDF anywhere on the window, or pick one from Recent. This tour uses a sample, so your files are not touched.',
    async run(d, api) {
      if (!api.demoOpen()) {
        await d.click(d.$(tid('welcome-open')) ? tid('welcome-open') : tid('open'), { real: false });
        await api.openDemo();
      }
      await d.el(`${page(1)}[data-rendered]`);
      d.spot(d.$('.viewer'));
      await d.wait(1800);
    },
  },
  {
    id: 'pages', since: '0.1.0',
    title: 'Move around',
    text: 'Zoom in and out, or fit the width or the whole page. Click a thumbnail on the left to jump to that page.',
    async run(d, api) {
      api.showSidebar();
      await d.click(tid('zoom-in'));
      await d.click(tid('zoom-in'));
      await d.click(tid('fit-page'));
      await d.click(thumb(1));
      await d.click(thumb(0));
    },
  },
  {
    id: 'rotate', since: '0.1.0',
    title: 'Rotate pages',
    text: 'Pick a page, then turn it left or right. Ctrl+click or Shift+click thumbnails to work on several pages at once.',
    async run(d) {
      await d.click(thumb(0));
      await d.click(tid('rotate-right'), { after: 1100 });
      await d.click(tid('rotate-left'), { after: 700 });
    },
  },
  {
    id: 'delete', since: '0.1.0',
    title: 'Delete, then undo',
    text: 'Delete removes the chosen pages (or press the Delete key). Made a mistake? Undo (Ctrl+Z) brings anything back.',
    async run(d) {
      await d.click(thumb(2));
      await d.click(tid('delete-pages'), { after: 1200 });
      await d.click(tid('undo'), { after: 900 });
    },
  },
  {
    id: 'merge', since: '0.1.0',
    title: 'Merge PDFs',
    text: 'Insert pages from another PDF to combine files. They go after the current page; drag thumbnails to change the order.',
    async run(d, api) {
      await d.click(lastThumb);
      await d.click(tid('insert-pdf'), { real: false });
      await api.insertDemo();
      await d.until(() => document.querySelectorAll(tid('thumb')).length > 4, 'the inserted pages');
      d.spot(d.$(tid('sidebar')));
      lastThumb().scrollIntoView({ block: 'nearest' });
      await d.wait(1600);
    },
  },
  {
    id: 'split', since: '0.1.0',
    title: 'Split or extract pages',
    text: 'Extract saves the pages you choose as a new PDF, or splits them into one PDF per page.',
    async run(d) {
      await d.click(tid('extract'));
      d.spot(await d.el(tid('extract-dialog')));
      await d.move(d.point(await d.el(tid('extract-range'))));
      await d.type(tid('extract-range'), '2-3');
      await d.click(tid('extract-each'), { spot: false });
      await d.wait(900);
      await d.click(tid('extract-cancel'), { spot: false });
    },
  },
  {
    id: 'text', since: '0.1.0',
    title: 'Add text and dates',
    text: 'Open the pen tools, pick Text or Date, and click on the page. Double-click text later to change it.',
    async run(d, api) {
      await annotTools(d, api);
      await showPage(d, api, 1);
      await d.click(tid('tool-text'));
      d.spot(d.$(page(1)));
      await d.tap(layer(1), 0.6, 0.22);
      await d.type(tid('text-editor'), 'Reviewed', { speed: 90 });
      await finishText(d);
      await d.click(tid('tool-date'));
      d.spot(d.$(page(1)));
      await d.tap(layer(1), 0.6, 0.27);
      await finishText(d);
      await d.wait(600);
    },
  },
  {
    id: 'edittext', since: '0.1.0',
    title: 'Change the page’s own text',
    text: 'Pick Edit text and click a line, then type the new words. Smirk PDF matches the size and font as closely as it can, but it may not be perfect, so check the page before saving.',
    async run(d, api) {
      await annotTools(d, api);
      await showPage(d, api, 2);
      await d.click(tid('tool-edittext'));
      d.spot(d.$(page(2)));
      await d.tap(layer(2), 0.25, 0.185);
      await d.el(tid('text-editor'));
      await d.wait(700);
      await d.type(tid('text-editor'), 'Sales went up in every region this year.', { speed: 45 });
      await finishText(d);
      await d.wait(700);
    },
  },
  {
    id: 'highlight', since: '0.1.0',
    title: 'Highlight and draw',
    text: 'Highlight text, draw freehand, or add boxes and arrows. Choose the colour and size in the bar above.',
    async run(d, api) {
      await annotTools(d, api);
      await showPage(d, api, 1);
      await d.click(tid('tool-highlight'));
      d.spot(d.$(page(1)));
      await d.drag(layer(1), [[0.09, 0.1], [0.62, 0.145]]);
      await d.click(tid('tool-ink'));
      d.spot(d.$(page(1)));
      await d.drag(layer(1), [[0.1, 0.36], [0.14, 0.33], [0.18, 0.37], [0.22, 0.33], [0.26, 0.37], [0.3, 0.34]]);
      await d.click(tid('tool-arrow'));
      d.spot(d.$(page(1)));
      await d.drag(layer(1), [[0.8, 0.4], [0.62, 0.3]]);
      await d.wait(500);
    },
  },
  {
    id: 'signature', since: '0.1.0',
    title: 'Sign',
    text: 'Draw your signature, or use a picture of it. Click where it goes, then drag it to move or pull its corner to resize.',
    async run(d, api) {
      await annotTools(d, api);
      await showPage(d, api, 4);
      await d.click(tid('tool-signature'));
      d.spot(await d.el(tid('signature-dialog')));
      if (!d.$(tid('sig-pad'))) await d.click(tid('sig-tab-draw'), { spot: false });
      // A made-up signature: a loop, then a few waves.
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push([0.15 + t * 0.7, 0.6 - Math.sin(t * Math.PI * 5) * 0.18 * (1 - t * 0.5) - Math.sin(t * Math.PI) * 0.12]);
      }
      await d.drag(tid('sig-pad'), pts, { stepMs: 10 });
      await d.click(tid('sig-ok'), { spot: false });
      d.spot(d.$(page(4)));
      await d.tap(layer(4), 0.35, 0.27);
      await d.wait(900);
    },
  },
  {
    id: 'image', since: '0.1.0',
    title: 'Add a picture',
    text: 'Pick Picture, choose a logo or photo, and click where it goes. Drag its corner to make it bigger or smaller.',
    async run(d, api) {
      await annotTools(d, api);
      await showPage(d, api, 2);
      await d.click(tid('tool-image'), { real: false });
      api.pickDemoPicture();
      d.spot(d.$(page(2)));
      await d.tap(layer(2), 0.72, 0.42);
      await d.wait(900);
    },
  },
  {
    id: 'save', since: '0.1.0',
    title: 'Save',
    text: 'Save (Ctrl+S) writes your changes into the file; Save As (Ctrl+Shift+S) makes a copy. Click ? at the top any time to watch this again.',
    async run(d) {
      await d.click(tid('save'), { real: false, after: 1200 });
      await d.click(tid('help'), { real: false, after: 1500 });
    },
  },
];
