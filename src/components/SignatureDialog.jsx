import { useEffect, useRef, useState } from 'react';
import { imageToSignature, savedSignatures, trimCanvas } from '../signature.js';

const PAD_W = 520, PAD_H = 180;

/**
 * Pick a signature: draw one, load a picture of one, or reuse a recent one.
 * onPick({ src, aspect }) gets a PNG data URL and its height/width ratio.
 */
export default function SignatureDialog({ onPick, onCancel }) {
  const [tab, setTab] = useState(savedSignatures.list().length ? 'saved' : 'draw');
  const [saved, setSaved] = useState(() => savedSignatures.list());
  const [drawn, setDrawn] = useState(false);
  const [image, setImage] = useState(null); // { file, sig }
  const [removeWhite, setRemoveWhite] = useState(true);
  const [error, setError] = useState('');
  const pad = useRef(null);
  const drawing = useRef(null);
  const fileRef = useRef(null);

  // Drawing pad: CSS size PAD_W×PAD_H, backed by device pixels for a sharp line.
  useEffect(() => {
    if (tab !== 'draw') return;
    const c = pad.current;
    const dpr = window.devicePixelRatio || 1;
    c.width = PAD_W * dpr * 2; c.height = PAD_H * dpr * 2; // ×2 so it stays crisp when enlarged on the page
    const ctx = c.getContext('2d');
    ctx.scale(dpr * 2, dpr * 2);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = '#1a2a6c';
    setDrawn(false);
  }, [tab]);

  const at = (e) => { const r = pad.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e) => {
    try { pad.current.setPointerCapture(e.pointerId); } catch { /* the tour's drawing has no live pointer */ }
    const ctx = pad.current.getContext('2d');
    const [x, y] = at(e);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.01, y); ctx.stroke();
    drawing.current = [x, y];
    setDrawn(true);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = pad.current.getContext('2d');
    const [x, y] = at(e);
    ctx.beginPath(); ctx.moveTo(...drawing.current); ctx.lineTo(x, y); ctx.stroke();
    drawing.current = [x, y];
  };
  const up = () => { drawing.current = null; };
  const clear = () => {
    const c = pad.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setDrawn(false);
  };

  const loadImage = async (file, rw) => {
    setError('');
    try {
      const sig = await imageToSignature(file, rw);
      if (!sig) throw new Error('The picture looks empty after removing the white background.');
      setImage({ file, sig });
    } catch (e) {
      setImage(null);
      setError(e.message?.includes('decode') || e.name === 'InvalidStateError' ? 'That file is not a picture Smirk PDF can read.' : e.message);
    }
  };

  const use = (sig) => { savedSignatures.add(sig); onPick(sig); };
  const ok = () => {
    if (tab === 'draw') {
      const sig = trimCanvas(pad.current);
      if (sig) use(sig);
    } else if (tab === 'image' && image) use(image.sig);
  };

  return (
    <div className="overlay">
      <div className="modal wide" data-testid="signature-dialog" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <h2>Signature</h2>
        <div className="tabs">
          {saved.length > 0 && <button type="button" className={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')} data-testid="sig-tab-saved">Recent</button>}
          <button type="button" className={tab === 'draw' ? 'on' : ''} onClick={() => setTab('draw')} data-testid="sig-tab-draw">Draw</button>
          <button type="button" className={tab === 'image' ? 'on' : ''} onClick={() => setTab('image')} data-testid="sig-tab-image">Picture</button>
        </div>

        {tab === 'saved' && (
          <div className="sig-list">
            {saved.map((s) => (
              <div key={s.src} className="sig-item">
                <button type="button" className="sig-pick" onClick={() => onPick(s)} data-testid="sig-saved" title="Use this signature">
                  <img src={s.src} alt="Saved signature" />
                </button>
                <button type="button" className="link" onClick={() => { savedSignatures.remove(s.src); const l = savedSignatures.list(); setSaved(l); if (!l.length) setTab('draw'); }}>Remove</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'draw' && (
          <>
            <canvas ref={pad} className="sig-pad" style={{ width: PAD_W, height: PAD_H }} data-testid="sig-pad"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
            <p className="muted">Sign above with the mouse or a pen.</p>
          </>
        )}

        {tab === 'image' && (
          <>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/bmp" hidden data-testid="sig-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadImage(f, removeWhite); }} />
            <div className="sig-preview">
              {image ? <img src={image.sig.src} alt="Signature from picture" data-testid="sig-preview" /> : <span className="muted">No picture chosen</span>}
            </div>
            <div className="row left">
              <button type="button" onClick={() => fileRef.current.click()}>Choose picture…</button>
              <label className="check">
                <input type="checkbox" checked={removeWhite} data-testid="sig-remove-white"
                  onChange={(e) => { setRemoveWhite(e.target.checked); if (image) loadImage(image.file, e.target.checked); }} />
                Remove white background
              </label>
            </div>
          </>
        )}

        {error && <p className="error">{error}</p>}
        <div className="row">
          {tab === 'draw' && <button type="button" onClick={clear} disabled={!drawn} className="push-left">Clear</button>}
          <button type="button" onClick={onCancel}>Cancel</button>
          {tab !== 'saved' && (
            <button type="button" className="primary" onClick={ok} data-testid="sig-ok"
              disabled={tab === 'draw' ? !drawn : !image}>Use signature</button>
          )}
        </div>
      </div>
    </div>
  );
}
