import { useEffect, useRef, useState } from 'react';
import { Aborted, createDirector } from '../tour/director.js';

/**
 * The tour player: plays plan.chapters one after another over the real app.
 * The app cannot be clicked meanwhile (a see-through shield); keys: Space pause,
 * ← → back / next, Esc skip.
 */
export default function Tour({ plan, version, api, onDone }) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState({ x: window.innerWidth / 2, y: window.innerHeight / 2, dur: 0 });
  const [spot, setSpot] = useState(null);
  const [ripple, setRipple] = useState(0);
  const director = useRef(null);
  const pausedRef = useRef(false);
  const done = useRef(false);
  const chapters = plan.chapters;
  const ch = chapters[idx];

  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (director.current) director.current.aborted = true;
    onDone();
  };
  const go = (i) => {
    if (i < 0) return;
    if (i >= chapters.length) finish();
    else setIdx(i);
  };

  // Play the current chapter; when it ends, wait a moment and move on.
  useEffect(() => {
    const d = createDirector({ cursor: setCursor, spot: setSpot, ripple: () => setRipple((n) => n + 1) });
    d.paused = pausedRef.current;
    director.current = d;
    setSpot(null); // each chapter points at its own things
    (async () => {
      try {
        await api.resetUi();
        if (ch.id !== 'open') await api.ensureDemo();
        await ch.run(d, api);
        await d.wait(1400);
        go(idx + 1);
      } catch (e) {
        if (e instanceof Aborted) return;
        // A chapter that fails must not trap the user: note it and carry on.
        console.error(e);
        (window.__pdfoolTourErrors ??= []).push(`${ch.id}: ${e.message}`);
        if (!d.aborted) go(idx + 1);
      }
    })();
    return () => { d.aborted = true; };
  }, [idx]);

  const togglePause = () => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
    if (director.current) director.current.paused = pausedRef.current;
  };

  // Keys drive the tour only; the app's own shortcuts are held off meanwhile.
  const keys = useRef({});
  keys.current = { togglePause, go, idx, finish };
  useEffect(() => {
    const onKey = (e) => {
      if (!e.isTrusted) return; // the tour's own key presses (finishing text) go through
      e.stopPropagation();
      e.preventDefault();
      const k = keys.current;
      if (e.key === 'Escape') k.finish();
      else if (e.key === ' ') k.togglePause();
      else if (e.key === 'ArrowRight') k.go(k.idx + 1);
      else if (e.key === 'ArrowLeft') k.go(k.idx - 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const heading = plan.mode === 'new' ? `What's new in Smirk PDF ${version}` : 'Welcome to Smirk PDF';
  return (
    <div className="tour" data-testid="tour" data-chapter={ch.id}>
      <div className="tour-shield" onPointerDown={(e) => e.preventDefault()} />
      {spot && <div className="tour-spot" style={{ left: spot.left - 6, top: spot.top - 6, width: spot.width + 12, height: spot.height + 12 }} />}
      <div className="tour-cursor" style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)`, transitionDuration: `${cursor.dur}ms` }}>
        {ripple > 0 && <span key={ripple} className="tour-ripple" />}
        <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
          <path d="M2 2 L2 21 L7 16.5 L10.5 24 L14 22.5 L10.6 15.2 L17.5 15 Z" fill="#fff" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="tour-card" role="dialog" aria-label={heading}>
        <div className="tour-head">
          <span className="tour-kicker">{heading}</span>
          <span className="muted" data-testid="tour-step">{idx + 1} / {chapters.length}</span>
        </div>
        <h2 data-testid="tour-title">{ch.title}</h2>
        <p>{ch.text}</p>
        <div className="tour-progress">
          {chapters.map((c, i) => (
            <button key={c.id} type="button" title={c.title} aria-label={c.title}
              className={i < idx ? 'done' : i === idx ? `now${paused ? ' paused' : ''}` : ''} onClick={() => go(i)} />
          ))}
        </div>
        <div className="tour-controls">
          <button type="button" onClick={() => go(idx - 1)} disabled={idx === 0} data-testid="tour-back">Back</button>
          <button type="button" onClick={togglePause} data-testid="tour-pause">{paused ? 'Play' : 'Pause'}</button>
          <button type="button" onClick={() => go(idx + 1)} data-testid="tour-next">{idx + 1 < chapters.length ? 'Next' : 'Done'}</button>
          <span className="grow" />
          <button type="button" className="link" onClick={finish} data-testid="tour-skip">
            {plan.mode === 'new' ? 'Close' : 'Skip tour'}
          </button>
        </div>
      </div>
    </div>
  );
}
