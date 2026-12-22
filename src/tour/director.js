// Plays tour chapters like a video: moves a fake cursor to real controls, shows a click,
// then really clicks them (or drags / types with synthetic events), so the app does
// exactly what the viewer sees. Pausing stops the clock; aborting (Next / Back / Skip)
// throws Aborted out of whatever the chapter is waiting on.

export class Aborted extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param ui { cursor({ x, y, dur }), spot(rect | null), ripple() }
 */
export function createDirector(ui) {
  let pos = [window.innerWidth / 2, window.innerHeight / 2];

  const d = {
    paused: false,
    aborted: false,

    /** Waits ms of playing time (pausing stops the clock). */
    async wait(ms) {
      let left = ms;
      while (left > 0) {
        if (d.aborted) throw new Aborted();
        const step = Math.min(left, 40);
        await sleep(step);
        if (!d.paused) left -= step;
      }
      if (d.aborted) throw new Aborted();
    },

    /** Waits until fn() is truthy (the app has caught up). */
    async until(fn, what, timeout = 10000) {
      const end = Date.now() + timeout;
      for (;;) {
        if (d.aborted) throw new Aborted();
        const v = fn();
        if (v) return v;
        if (Date.now() > end) throw new Error(`Tour: gave up waiting for ${what}`);
        await sleep(50);
      }
    },

    $: (sel) => document.querySelector(sel),

    /** An element: a CSS selector or a function returning one; waits for it to exist. */
    el(target) {
      return d.until(() => (typeof target === 'function' ? target() : document.querySelector(target)), String(target));
    },

    point(el, fx = 0.5, fy = 0.5) {
      const r = el.getBoundingClientRect();
      return [r.left + r.width * fx, r.top + r.height * fy];
    },

    spot(el) { ui.spot(el ? el.getBoundingClientRect() : null); },

    /** Glides the cursor to a point; longer trips take a little longer. */
    async move([x, y]) {
      const dist = Math.hypot(x - pos[0], y - pos[1]);
      const dur = Math.round(Math.min(900, Math.max(250, 200 + dist * 0.7)));
      pos = [x, y];
      ui.cursor({ x, y, dur });
      await d.wait(dur + 60);
    },

    /** Moves to a control, shows the click, and clicks it unless real is false. */
    async click(target, { real = true, spot = true, fx = 0.5, fy = 0.5, after = 450 } = {}) {
      const el = await d.el(target);
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (spot) d.spot(el);
      await d.move(d.point(el, fx, fy));
      ui.ripple();
      await d.wait(220);
      if (real) el.click();
      await d.wait(after);
    },

    pointer(el, type, [x, y]) {
      el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0,
        buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
    },

    /** A click on a spot of an element that listens to pointer events (the page, the pad). */
    async tap(target, fx, fy) {
      const el = await d.el(target);
      const p = d.point(el, fx, fy);
      await d.move(p);
      ui.ripple();
      d.pointer(el, 'pointerdown', p);
      d.pointer(el, 'pointerup', p);
      await d.wait(400);
    },

    /** Presses, moves through the points (fractions of the element), releases. */
    async drag(target, points, { stepMs = 18 } = {}) {
      const el = await d.el(target);
      const pts = points.map(([fx, fy]) => d.point(el, fx, fy));
      await d.move(pts[0]);
      d.pointer(el, 'pointerdown', pts[0]);
      for (let i = 1; i < pts.length; i++) {
        // Fill in between the given points so lines look drawn, not jumped.
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 8));
        for (let k = 1; k <= n; k++) {
          const p = [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n];
          pos = p;
          ui.cursor({ x: p[0], y: p[1], dur: 0 });
          d.pointer(el, 'pointermove', p);
          await d.wait(stepMs);
        }
      }
      d.pointer(el, 'pointerup', pts.at(-1));
      await d.wait(350);
    },

    /** Types into an input or textarea a letter at a time (React sees each change). */
    async type(target, text, { speed = 60 } = {}) {
      const el = await d.el(target);
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      for (let i = 0; i <= text.length; i++) {
        set.call(el, text.slice(0, i));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        if (i) await d.wait(speed);
      }
    },

    /** A key press sent to an element (e.g. Ctrl+Enter to finish typing). */
    key(el, key, { ctrlKey = false } = {}) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }));
    },
  };
  return d;
}
