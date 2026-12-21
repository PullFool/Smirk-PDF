import { useEffect, useRef } from 'react';
import { IconClose, IconDown, IconUp } from './icons.jsx';

export default function SearchBar({ query, setQuery, search, onClose, focusSeq }) {
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, [focusSeq]);

  const status = !query.trim() ? ''
    : search.hits.length ? `${search.activeIndex + 1} of ${search.hits.length}${search.searching ? '+' : ''}`
      : search.searching ? 'Searching…' : 'No results';

  return (
    <div className="searchbar" data-testid="searchbar">
      <input ref={input} data-testid="search-input" placeholder="Find in document" value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (e.shiftKey) search.prev(); else search.next(); }
          if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }} />
      <span className="search-status" data-testid="search-status">{status}</span>
      <button type="button" className="tool" title="Previous (Shift+Enter)" onClick={search.prev} disabled={!search.hits.length} data-testid="search-prev"><IconUp /></button>
      <button type="button" className="tool" title="Next (Enter)" onClick={search.next} disabled={!search.hits.length} data-testid="search-next"><IconDown /></button>
      <button type="button" className="tool" title="Close (Esc)" onClick={onClose} data-testid="search-close"><IconClose /></button>
    </div>
  );
}
