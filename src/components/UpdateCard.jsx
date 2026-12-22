import { useEffect, useState } from 'react';
import { download, findUpdate, runInstallerAndQuit } from '../updater.js';

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Bottom-right card when a newer signed release exists. Installs only when asked, and
 * `guard` first offers to save unsaved changes (the app closes to update).
 */
export default function UpdateCard({ version, guard, hidden }) {
  const [update, setUpdate] = useState(null);
  const [dismissed, setDismissed] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    // A failed check is silent: no network, or no release yet.
    const check = () => findUpdate(version).then((u) => { if (alive) setUpdate(u); }, () => {});
    const first = setTimeout(check, 3000);
    const id = setInterval(check, CHECK_EVERY_MS);
    return () => { alive = false; clearTimeout(first); clearInterval(id); };
  }, [version]);

  if (hidden || !update || dismissed === update.version) return null;

  const install = async () => {
    setError('');
    setProgress(0);
    try {
      runInstallerAndQuit(await download(update, setProgress));
    } catch (e) {
      setProgress(null);
      setError(e.message);
    }
  };

  const busy = progress !== null;
  return (
    <div className="update-card" data-testid="update-card" role="status">
      <div className="update-title">Update available: Smirk PDF {update.version}</div>
      {update.notes && !busy && <div className="muted update-notes">{update.notes}</div>}
      {busy && <div className="muted" data-testid="update-progress">Downloading… {Math.round(progress * 100)}%</div>}
      {error && <div className="error" data-testid="update-error">{error}</div>}
      <div className="row">
        {!busy && <button type="button" data-testid="update-later" onClick={() => setDismissed(update.version)}>Later</button>}
        <button type="button" className="primary" data-testid="update-install" disabled={busy} onClick={() => guard(install)}>
          {busy ? 'Installing…' : 'Install and restart'}
        </button>
      </div>
    </div>
  );
}
