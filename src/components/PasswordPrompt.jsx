import { useState } from 'react';

export default function PasswordPrompt({ name, wrong, onSubmit, onCancel }) {
  const [pw, setPw] = useState('');
  return (
    <div className="overlay">
      <form className="modal" data-testid="password-dialog" onSubmit={(e) => { e.preventDefault(); onSubmit(pw); setPw(''); }}>
        <h2>Password needed</h2>
        <p className="muted">“{name}” is protected. Enter its password to open it.</p>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} data-testid="pdf-password" />
        {wrong && <p className="error" data-testid="password-error">Wrong password. Try again.</p>}
        <div className="row">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="primary" disabled={!pw} data-testid="password-ok">Open</button>
        </div>
      </form>
    </div>
  );
}
