import { IconFile, IconOpen } from './icons.jsx';
import logo from '../assets-logo.png';

export default function Welcome({ recentFiles, onOpen, onOpenPath, onForget }) {
  return (
    <div className="welcome" data-testid="welcome">
      <div className="welcome-card">
        <img className="welcome-logo" src={logo} alt="" width="112" height="112" />
        <h1>Smirk PDF</h1>
        <p className="muted">Open a PDF, or drop one anywhere in this window.</p>
        <button type="button" className="primary" onClick={onOpen} data-testid="welcome-open">
          <IconOpen /> Open PDF…
        </button>
        {recentFiles.length > 0 && (
          <section className="recent">
            <h2>Recent</h2>
            <ul>
              {recentFiles.map((r) => (
                <li key={r.path}>
                  <button type="button" className="recent-item" onClick={() => onOpenPath(r.path)} title={r.path} data-testid="recent-item">
                    <IconFile />
                    <span className="recent-name">{r.name}</span>
                    <span className="recent-path">{r.path}</span>
                  </button>
                  <button type="button" className="link" onClick={() => onForget(r.path)} title="Remove from list">×</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
