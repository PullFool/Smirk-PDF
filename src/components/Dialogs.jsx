import { useState } from 'react';
import { parseRange } from '../pages.js';

/** Extract pages: which pages, and one file or one file per page. */
export function ExtractDialog({ count, initialRange, onExtract, onCancel }) {
  const [range, setRange] = useState(initialRange);
  const [each, setEach] = useState(false);
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    try {
      onExtract(parseRange(range, count), each);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="overlay">
      <form className="modal" data-testid="extract-dialog" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <h2>Extract pages</h2>
        <label className="field">
          <span>Pages (1–{count})</span>
          <input autoFocus value={range} onChange={(e) => { setRange(e.target.value); setError(''); }}
            placeholder="e.g. 1-3, 5" data-testid="extract-range" />
        </label>
        <label className="check">
          <input type="radio" name="mode" checked={!each} onChange={() => setEach(false)} /> As one PDF
        </label>
        <label className="check">
          <input type="radio" name="mode" checked={each} onChange={() => setEach(true)} data-testid="extract-each" /> One PDF per page (split)
        </label>
        {error && <p className="error" data-testid="extract-error">{error}</p>}
        <div className="row">
          <button type="button" onClick={onCancel} data-testid="extract-cancel">Cancel</button>
          <button type="submit" className="primary" data-testid="extract-ok">Extract…</button>
        </div>
      </form>
    </div>
  );
}

/** "Save changes?" before something would throw the edits away. */
export function UnsavedDialog({ name, onSave, onDiscard, onCancel }) {
  return (
    <div className="overlay">
      <div className="modal" data-testid="unsaved-dialog" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <h2>Save changes?</h2>
        <p className="muted">“{name}” has changes that are not saved yet.</p>
        <div className="row">
          <button type="button" onClick={onCancel} data-testid="unsaved-cancel">Cancel</button>
          <button type="button" onClick={onDiscard} data-testid="unsaved-discard">Don’t save</button>
          <button type="button" className="primary" onClick={onSave} autoFocus data-testid="unsaved-save">Save</button>
        </div>
      </div>
    </div>
  );
}
